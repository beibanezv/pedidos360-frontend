import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, defaultIfEmpty, exhaustMap, filter, forkJoin, of, take, timeout, timer } from 'rxjs';

import { Producto, formatPrecio } from '../core/models/producto';
import { ProductoArte } from '../core/components/producto-arte/producto-arte';
import {
  CarritoDTO,
  CarritoItemDTO,
  precioItem,
  totalCarrito,
} from '../core/models/carrito';
import { CarritoService } from '../services/carrito.service';
import { CuponService } from '../services/cupon.service';
import { ValidacionCuponDTO, descuentoEstimadoClp } from '../core/models/cupon';
import { OrdenService } from '../services/orden.service';
import { ProductoService } from '../services/producto.service';
import { AuthService } from '../core/security/auth.service';
import { CognitoAuthService } from '../core/security/cognito-auth.service';

interface ItemVista {
  item: CarritoItemDTO;
  producto: Producto | null;
}

@Component({
  selector: 'app-carrito',
  imports: [RouterLink, ProductoArte],
  templateUrl: './carrito.html',
  styleUrl: './carrito.css',
})
export class Carrito {
  private readonly carritoService = inject(CarritoService);
  private readonly cupones = inject(CuponService);
  private readonly productoService = inject(ProductoService);
  private readonly ordenes = inject(OrdenService);
  private readonly auth = inject(AuthService);
  private readonly cognito = inject(CognitoAuthService);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly consultandoOrden = signal(false);

  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly mensaje = signal('');
  protected readonly carrito = signal<CarritoDTO | null>(null);
  protected readonly catalogo = signal<Map<string, Producto>>(new Map());
  // Las cuentas corporativas de Azure no siempre traen email en el token:
  // en ese caso se lo pedimos al comprador antes de finalizar.
  protected readonly pideEmail = signal(false);
  protected readonly emailCompra = signal('');
  protected readonly ordenId = signal('');
  // C2: una clave por operación, conservada ante un resultado incierto.
  private readonly claveCheckout = signal<string | null>(null);
  protected readonly registrando = signal(false);
  protected readonly errorRegistro = signal('');
  protected readonly textoCupon = signal('');
  protected readonly cuponAplicado = signal<ValidacionCuponDTO | null>(null);
  protected readonly cuponError = signal('');
  protected readonly validandoCupon = signal(false);
  // Identidad dueña del cupón validado; null = aún sin claims (se tolera hasta que carguen).
  private identidadCupon: string | null = null;

  // Un cupón validado por otra identidad (cambio de cuenta en la misma sesión SPA)
  // no descuenta ni se envía: el carrito ya es del nuevo usuario (ver App).
  protected readonly cuponVigente = computed(() => {
    const aplicado = this.cuponAplicado();
    return aplicado && (this.identidadCupon === null || this.identidadCupon === this.identidadActual())
      ? aplicado
      : null;
  });

  protected readonly items = computed(() => this.carrito()?.items ?? []);
  protected readonly total = computed(() => totalCarrito(this.items()));
  protected readonly descuento = computed(() => {
    const cupon = this.cuponVigente();
    return cupon ? descuentoEstimadoClp(this.total(), cupon.descuentoPct) : 0;
  });
  protected readonly totalFinal = computed(() => this.total() - this.descuento());

  /** Une cada ítem del carrito con su producto del catálogo (si todavía existe). */
  protected readonly itemsVista = computed<ItemVista[]>(() =>
    this.items().map((item) => ({
      item,
      producto: this.catalogo().get(item.productoId) ?? null,
    })),
  );

  protected readonly precio = formatPrecio;

  constructor() {
    this.cargar();
  }

  subtotal(item: CarritoItemDTO): number {
    return precioItem(item) * item.cantidad;
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    forkJoin({
      productos: this.productoService.getProductos(),
      carrito: this.carritoService.obtenerCarrito(),
    }).subscribe({
      next: ({ productos, carrito }) => {
        this.catalogo.set(new Map(productos.map((p) => [p.id, p])));
        this.carrito.set(carrito);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(err.status ? `Error ${err.status} al cargar el carrito.` : 'No se pudo cargar el carrito.');
      },
    });
  }

  mas(item: CarritoItemDTO): void {
    this.cambiarCantidad(item, item.cantidad + 1);
  }

  menos(item: CarritoItemDTO): void {
    if (item.cantidad > 1) this.cambiarCantidad(item, item.cantidad - 1);
  }

  private cambiarCantidad(item: CarritoItemDTO, cantidad: number): void {
    this.carritoService.actualizarCantidad(item, cantidad).subscribe({
      next: () => this.cargar(),
      error: () => this.error.set('No se pudo actualizar la cantidad.'),
    });
  }

  eliminar(item: CarritoItemDTO): void {
    this.carritoService.eliminarItem(item).subscribe({
      next: () => this.cargar(),
      error: () => this.error.set('No se pudo eliminar el ítem.'),
    });
  }

  aplicarCupon(): void {
    if (this.validandoCupon() || this.registrando()) return;
    const codigo = this.textoCupon().trim();
    if (!codigo) {
      this.cuponError.set('Ingresa un código de cupón.');
      return;
    }
    this.validandoCupon.set(true);
    this.cuponError.set('');
    this.cupones.validar(codigo).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (res) => {
        this.validandoCupon.set(false);
        if (!res.valido) {
          this.limpiarCupon(false);
          this.cuponError.set(res.motivo?.trim() ? res.motivo : 'El cupón no es válido.');
          return;
        }
        this.cuponAplicado.set({ ...res, codigo: res.codigo?.trim() ? res.codigo : codigo });
        this.identidadCupon = this.identidadActual();
        // El código forma parte de la intención: una clave conservada tras un
        // resultado incierto no debe reutilizarse con un cupón distinto.
        this.claveCheckout.set(null);
      },
      error: (err) => {
        this.validandoCupon.set(false);
        this.limpiarCupon(false);
        if (err?.status === 404) {
          this.cuponError.set('El cupón no existe.');
        } else {
          this.cuponError.set(err?.error?.motivo?.trim() ? err.error.motivo : 'No se pudo validar el cupón. Inténtalo nuevamente.');
        }
      },
    });
  }

  retirarCupon(): void {
    if (this.validandoCupon() || this.registrando()) return;
    this.limpiarCupon(true);
    // Sin cupón la intención también cambia: la próxima compra lleva clave nueva.
    this.claveCheckout.set(null);
  }

  private limpiarCupon(limpiaTexto: boolean): void {
    this.cuponAplicado.set(null);
    this.identidadCupon = null;
    this.cuponError.set('');
    if (limpiaTexto) this.textoCupon.set('');
  }

  private identidadActual(): string | null {
    if (this.auth.logueado()) return this.auth.oid() ?? null;
    if (this.cognito.logueadoCognito()) return this.cognito.claimsCognito().sub ?? null;
    return null;
  }

  /** Cupón a enviar al checkout; si quedó inválido por cambio de identidad, se descarta. */
  private cuponParaCheckout(): string | undefined {
    if (this.cuponAplicado() && !this.cuponVigente()) this.limpiarCupon(true);
    return this.cuponVigente()?.codigo;
  }

  async finalizarCompra(): Promise<void> {
    if (this.registrando()) return;
    await this.auth.asegurarClaims();
    if (this.emailDelToken()) {
      this.enviarCheckout();
    } else {
      this.pideEmail.set(true);
    }
  }

  confirmarConEmail(): void {
    const email = this.emailCompra().trim();
    if (!/.+@.+\..+/.test(email)) {
      this.error.set('Escribe un correo válido para enviarte la confirmación.');
      return;
    }
    this.pideEmail.set(false);
    this.enviarCheckout(email);
  }

  reintentarRegistro(): void {
    if (this.ordenId()) this.esperarOrden(this.ordenId());
  }

  private emailDelToken(): string | null {
    if (this.cognito.logueadoCognito()) {
      return this.cognito.claimsCognito().email ?? null;
    }
    const mail = this.auth.claims()['email'] ?? this.auth.claims()['preferred_username'];
    return typeof mail === 'string' && mail ? mail : null;
  }

  private enviarCheckout(email?: string): void {
    if (this.registrando()) return;
    const codigoCupon = this.cuponParaCheckout();
    if (codigoCupon && this.totalFinal() <= 0) {
      this.cuponError.set('Este cupón cubre el 100% del total; se requiere un monto mayor a cero para pagar con Webpay.');
      return;
    }
    // Si el resultado fue incierto se conserva la misma clave para el reintento.
    if (!this.claveCheckout()) this.claveCheckout.set(crypto.randomUUID());
    this.registrando.set(true);
    this.error.set('');
    this.errorRegistro.set('');
    this.carritoService.checkout(email, this.claveCheckout() ?? undefined, codigoCupon).subscribe({
      next: (res) => {
        this.claveCheckout.set(null);
        let texto = res.ordenId ? 'Orden N° ' + res.ordenId.slice(0, 8) + ' recibida.' : 'Compra recibida.';
        const aplicado = res.codigoCupon ?? codigoCupon;
        if (aplicado && res.descuentoClp != null) {
          texto += ` Cupón ${aplicado} aplicado: -${formatPrecio(res.descuentoClp)}.`;
        }
        this.mensaje.set(texto);
        // La compra se hizo con este cupón: no queda aplicado para una próxima.
        this.limpiarCupon(true);

        this.ordenId.set(res.ordenId ?? '');
        this.cargar();
        if (res.ordenId) this.esperarOrden(res.ordenId);
        else this.registrando.set(false);
      },
      error: (fallo) => {
        this.registrando.set(false);
        if (fallo.status === 409) {
          this.claveCheckout.set(null);
          this.error.set('No hay stock suficiente para completar la compra. Tu carrito se conserva.');
        } else if (fallo.status === 400 && codigoCupon) {
          // El backend revalidó al confirmar y rechazó el cupón: se retira y el
          // carrito queda visible para corregir o seguir sin descuento.
          this.claveCheckout.set(null);
          const detalleBackend = typeof fallo.error?.message === 'string' ? fallo.error.message : '';
          if (detalleBackend.includes('100%')) {
            this.cuponError.set(detalleBackend);
            return;
          }
          this.limpiarCupon(true);
          this.cuponError.set('El cupón ya no es válido. Tu carrito se conserva; puedes ingresar otro código.');
        } else if (fallo.status === 400) {
          this.claveCheckout.set(null);
          this.error.set('No se pudo completar la compra.');
        } else {
          this.error.set('No pudimos confirmar la compra. Puedes reintentar sin generar otra orden.');
        }
      },
    });
  }

  /** Espera la confirmación de stock y navega al pago al reservar. */
  private esperarOrden(ordenId: string): void {
    if (this.consultandoOrden()) return;
    this.consultandoOrden.set(true);
    this.registrando.set(true);
    this.errorRegistro.set('');
    timer(0, 850).pipe(
      take(6),
      exhaustMap(() => this.ordenes.consultar(ordenId).pipe(
        timeout(1800),
        catchError(() => of(null)),
      )),
      filter(orden => orden !== null && orden.estado !== 'REGISTRADA'),
      take(1),
      defaultIfEmpty(null),
      takeUntilDestroyed(this.destroy),
    ).subscribe(orden => {
      this.consultandoOrden.set(false);
      this.registrando.set(false);
      const numero = ordenId.slice(0, 8);
      switch (orden?.estado) {
        case 'RESERVADA':
          this.mensaje.set('Orden N° ' + numero + ' reservada.');
          if (!orden.requiereRevision) {
            void this.router.navigate(['/pago', ordenId], {
              replaceUrl: true,
            });
          } else {
            this.mensaje.set('Orden N° ' + numero + ' reservada. Revisa el detalle en Mis órdenes.');
          }
          break;
        case 'SIN_STOCK':
          this.mensaje.set('La orden N° ' + numero + ' no pudo reservarse por falta de stock.');
          break;
        case 'PAGO_PENDIENTE':
        case 'PAGO_APROBADO':
        case 'CANCELADA':
        case 'EXPIRADA':
          this.mensaje.set('Consulta el estado de la orden N° ' + numero + ' en Mis órdenes.');
          break;
        default:
          this.errorRegistro.set('Todavía no se confirma la reserva. Puedes consultar nuevamente.');
      }
    });
  }
}
