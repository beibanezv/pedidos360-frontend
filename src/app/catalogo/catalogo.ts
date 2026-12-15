import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, catchError, exhaustMap, of, take, timeout, timer } from 'rxjs';

import { AuthService } from '../core/security/auth.service';
import { CognitoAuthService } from '../core/security/cognito-auth.service';
import { BotonAgregar } from '../core/components/boton-agregar/boton-agregar';
import { ProductoArte } from '../core/components/producto-arte/producto-arte';
import { Producto, formatPrecio } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';
import { ExperienciaService } from '../services/experiencia.service';

@Component({
  selector: 'app-catalogo',
  imports: [ProductoArte, BotonAgregar],
  templateUrl: './catalogo.html',
  styleUrl: './catalogo.css',
})
export class Catalogo {
  private readonly productosService = inject(ProductoService);
  private readonly auth = inject(AuthService);
  private readonly cognito = inject(CognitoAuthService);
  private readonly experiencia = inject(ExperienciaService);
  private readonly destroy = inject(DestroyRef);
  private consultaDetalle?: Subscription;

  protected readonly productos = signal<Producto[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly errorMensaje = signal('');
  protected readonly precio = formatPrecio;
  protected readonly detalle = signal<Producto | null>(null);
  protected readonly cargandoDetalle = signal(false);
  protected readonly detalleError = signal(false);
  protected readonly enSesion = computed(() => this.auth.logueado() || this.cognito.logueadoCognito());
  protected readonly recomendados = signal<Producto[]>([]);
  protected readonly estadoRecomendados = signal<'cargando' | 'listo' | 'error'>('cargando');
  private readonly revision = signal({ trasDetalle: false });

  constructor() {
    this.cargarCatalogo();
    effect(onCleanup => {
      const { trasDetalle } = this.revision();
      if (!this.enSesion()) {
        this.recomendados.set([]);
        return;
      }
      if (!trasDetalle) this.estadoRecomendados.set('cargando');
      const obtener = () => this.experiencia.recomendaciones().pipe(
        timeout(3500),
        catchError(() => of(null)),
      );
      // Kafka puede tardar en reflejar la ficha. Mantén la lista visible durante la consulta.
      let recibida = false;
      const consulta = (trasDetalle
        ? timer(450, 1350).pipe(take(4), exhaustMap(obtener))
        : obtener()).subscribe({
          next: productos => {
            if (productos === null) return;
            recibida = true;
            this.recomendados.set(productos);
            this.estadoRecomendados.set('listo');
          },
          complete: () => {
            if (!recibida) this.estadoRecomendados.set('error');
          },
        });
      onCleanup(() => consulta.unsubscribe());
    });
  }

  actualizarRecomendaciones(): void {
    this.revision.set({ trasDetalle: false });
  }

  abrirDetalle(producto: Producto, dialogo: HTMLDialogElement): void {
    this.consultaDetalle?.unsubscribe();
    this.detalle.set(producto);
    this.detalleError.set(false);
    this.cargandoDetalle.set(true);
    dialogo.showModal();
    this.consultaDetalle = this.productosService.getDetalle(producto.id)
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: recibido => {
          this.detalle.set(recibido);
          this.cargandoDetalle.set(false);
          this.revision.set({ trasDetalle: true });
        },
        error: () => {
          this.detalleError.set(true);
          this.cargandoDetalle.set(false);
        },
      });
  }

  cargarCatalogo(): void {
    this.cargando.set(true);
    this.error.set(false);
    this.productosService.getProductos().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: (lista) => {
        this.productos.set(lista);
        this.cargando.set(false);
      },
      error: (fallo) => {
        this.error.set(true);
        this.errorMensaje.set(
          fallo.status === 503
            ? 'El catálogo no está disponible en este momento (503). Inténtalo nuevamente.'
            : 'No se pudo cargar el catálogo. Revisa tu conexión e inténtalo nuevamente.',
        );
        this.cargando.set(false);
      },
    });
  }
}
