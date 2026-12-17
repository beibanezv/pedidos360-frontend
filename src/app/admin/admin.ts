import { Component, OnInit, computed, inject, signal } from '@angular/core';

import { Categoria, Producto, formatPrecio } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';
import { CuponService } from '../services/cupon.service';
import { AuditoriaOrden } from './auditoria-orden';

// Reponer cuando queden 5 o menos unidades; el umbral se muestra en el resumen.
const UMBRAL_BAJO = 5;
const STOCK_MAXIMO = 2_147_483_647;

@Component({
  selector: 'app-admin',
  imports: [AuditoriaOrden],
  template: `
    <main class="wrap">
      <section class="cuenta admin">
        <h1>Panel de administración</h1>
        <p class="lead">
          Accesible solo para el rol <span class="role-chip admin">Admin</span>.
          Crea productos, repón stock y elimina los que ya no vendas.
        </p>
        @if (mensaje()) {
          <p class="lead" role="status">{{ mensaje() }}</p>
        }

        <button type="button" class="btn-ghost" (click)="verAuditoria.set(!verAuditoria())"
          [attr.aria-expanded]="verAuditoria()">
          {{ verAuditoria() ? 'Ocultar seguimiento de órdenes' : 'Consultar seguimiento de órdenes' }}
        </button>
        @if (verAuditoria()) { <app-auditoria-orden /> }

        <h2>Resumen de inventario</h2>
        <dl class="resumen">
          <div><dt>Productos</dt><dd>{{ resumen().productos }}</dd></div>
          <div><dt>Unidades</dt><dd>{{ resumen().unidades }}</dd></div>
          <div><dt>Valor inventario</dt><dd>{{ formatPrecio(resumen().valor) }}</dd></div>
          <div><dt>Stock bajo (≤ {{ umbralBajo }})</dt><dd [class.alerta]="resumen().bajos > 0">{{ resumen().bajos }}</dd></div>
          <div><dt>Agotados</dt><dd [class.alerta]="resumen().agotados > 0">{{ resumen().agotados }}</dd></div>
        </dl>

        <h2>Agregar producto</h2>
        <form #formulario (submit)="$event.preventDefault(); crear(formulario, nombre.value, artista.value, categoria.value, precio.value, stock.value, descripcion.value)">
          <fieldset class="login-form" [disabled]="creando()">
            <label class="campo">
              <span>Nombre</span>
              <input #nombre name="nombre" type="text" autocomplete="off" />
            </label>
            <label class="campo">
              <span>Artista o marca</span>
              <input #artista name="artista" type="text" autocomplete="off" />
            </label>
            <label class="campo">
              <span>Categoría</span>
              <select #categoria name="categoria">
                @for (c of categorias; track c) {
                  <option [value]="c">{{ c }}</option>
                }
              </select>
            </label>
            <label class="campo">
              <span>Precio CLP</span>
              <input #precio name="precio" type="number" min="0" [max]="precioMaximo" step="1" />
            </label>
            <label class="campo">
              <span>Stock</span>
              <input #stock name="stock" type="number" min="0" [max]="stockMaximo" step="1" />
            </label>
            <label class="campo">
              <span>Descripción (opcional)</span>
              <input #descripcion name="descripcion" type="text" maxlength="2000" autocomplete="off" />
            </label>
            <button class="btn-primary" type="submit">{{ creando() ? 'Creando producto…' : 'Crear producto' }}</button>
          </fieldset>
        </form>

        <h2>Crear cupón</h2>
        @if (mensajeCupon()) {
          <p class="lead" role="status" aria-live="polite">{{ mensajeCupon() }}</p>
        }
        <form #formCupon (submit)="$event.preventDefault(); crearCupon(formCupon, codigoCupon.value, descuentoPct.value, usosMaximos.value, expiraEn.value)">
          <fieldset class="login-form" [disabled]="creandoCupon()">
            <label class="campo">
              <span>Código</span>
              <input #codigoCupon name="codigoCupon" type="text" autocomplete="off" />
            </label>
            <label class="campo">
              <span>Descuento %</span>
              <input #descuentoPct name="descuentoPct" type="number" min="1" max="100" step="1" inputmode="numeric" />
            </label>
            <label class="campo">
              <span>Usos máximos</span>
              <input #usosMaximos name="usosMaximos" type="number" min="1" step="1" inputmode="numeric" />
            </label>
            <label class="campo">
              <span>Expira el</span>
              <input #expiraEn name="expiraEn" type="datetime-local" />
            </label>
            <button class="btn-primary" type="submit">{{ creandoCupon() ? 'Creando cupón…' : 'Crear cupón' }}</button>
          </fieldset>
        </form>

        <h2>Inventario ({{ lista().length }})</h2>
        <ul class="inventario">
          @for (p of lista(); track p.id) {
            <li class="fila">
              <div class="producto">
                <strong>{{ p.titulo }}</strong>
                <span class="artist">{{ p.artista }} · {{ p.etiqueta }}</span>
              </div>
              <span class="price">{{ formatPrecio(p.precio) }}</span>
              <span class="stock" [class.bajo]="p.stock > 0 && p.stock <= umbralBajo" [class.agotado]="p.stock === 0">
                {{ p.stock === 0 ? 'Agotado' : p.stock + ' en stock' }}
              </span>
              <div class="acciones">
                @if (editando() === p.id) {
                  <input #stockNuevo class="stock-input" type="number" min="0" [max]="stockMaximo" step="1" [value]="p.stock"
                    aria-label="Nuevo stock"
                    (keydown.enter)="guardarStock(p, stockNuevo.value)"
                    (keydown.escape)="editando.set(null)" />
                  <button class="btn-ghost" type="button" [disabled]="guardando()" (click)="guardarStock(p, stockNuevo.value)">Guardar</button>
                  <button class="btn-ghost" type="button" [disabled]="guardando()" (click)="editando.set(null)">Cancelar</button>
                } @else if (confirmando() === p.id) {
                  <span class="aviso">¿Eliminar «{{ p.titulo }}»?</span>
                  <button class="btn-ghost peligro" type="button" (click)="eliminar(p.id)">Sí, eliminar</button>
                  <button class="btn-ghost" type="button" (click)="confirmando.set(null)">Cancelar</button>
                } @else {
                  <button class="btn-ghost" type="button" (click)="editarStock(p.id)">Editar stock</button>
                  <button class="btn-ghost" type="button" (click)="confirmando.set(p.id)">Eliminar</button>
                }
              </div>
            </li>
          } @empty {
            <li class="lead">Sin productos en el catálogo.</li>
          }
        </ul>
      </section>
    </main>
  `,
  styles: `
    fieldset.login-form { border: 0; padding: 0; min-inline-size: 0; }
    .cuenta.admin { max-width: 960px; }
    h2 { margin-top: 32px; }
    .resumen {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 1px;
      background: var(--hair); border: 1px solid var(--hair); margin: 16px 0 0;
    }
    .resumen > div { background: var(--ink); padding: 12px 14px; display: grid; gap: 4px; }
    .resumen dt { font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.05em; color: var(--sage); }
    .resumen dd { margin: 0; font-family: 'IBM Plex Mono', monospace; font-size: 18px; color: var(--paper); }
    .resumen dd.alerta { color: var(--copper); }
    .inventario { list-style: none; padding: 0; margin: 16px 0 0; border-top: 1px solid var(--hair); }
    .fila {
      display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto;
      align-items: center; gap: 12px 24px; padding: 14px 0;
      border-bottom: 1px solid var(--hair);
    }
    .producto { display: grid; gap: 4px; min-width: 0; }
    .producto strong { font-size: 15px; }
    .stock {
      font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.04em;
      padding: 5px 10px; border-radius: 20px; border: 1px solid var(--sage); color: var(--sage);
      white-space: nowrap;
    }
    .stock.bajo { border-color: var(--copper); color: var(--copper); }
    .stock.agotado { border-color: var(--rust); color: var(--rust); }
    .acciones { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
    .aviso { font-size: 12px; color: var(--paper-dim); }
    .stock-input {
      width: 80px; padding: 6px 8px; background: var(--panel); color: var(--paper);
      border: 1px solid var(--copper); border-radius: 4px;
      font-family: 'IBM Plex Mono', monospace; font-size: 13px;
    }
    .btn-ghost:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-ghost.peligro { border-color: var(--rust); color: var(--rust); }
    @media (max-width: 640px) {
      .fila { grid-template-columns: minmax(0, 1fr) auto; }
      .producto { grid-column: 1 / -1; }
      .acciones { grid-column: 1 / -1; justify-content: flex-start; }
    }
  `,
})
export class Admin implements OnInit {
  private readonly productos = inject(ProductoService);
  private readonly cupones = inject(CuponService);

  protected readonly lista = signal<Producto[]>([]);
  protected readonly verAuditoria = signal(false);
  protected readonly mensaje = signal('');
  protected readonly confirmando = signal<string | null>(null);
  protected readonly editando = signal<string | null>(null);
  protected readonly guardando = signal(false);
  protected readonly creando = signal(false);
  protected readonly creandoCupon = signal(false);
  protected readonly mensajeCupon = signal('');
  protected readonly stockMaximo = STOCK_MAXIMO;
  protected readonly precioMaximo = Number.MAX_SAFE_INTEGER;
  protected readonly umbralBajo = UMBRAL_BAJO;
  protected readonly formatPrecio = formatPrecio;
  protected readonly categorias: Categoria[] = ['vinilo', 'tornamesa', 'audifono', 'amplificador'];
  protected readonly resumen = computed(() => {
    const items = this.lista();
    return {
      productos: items.length,
      unidades: items.reduce((total, p) => total + p.stock, 0),
      valor: items.reduce((total, p) => total + p.precio * p.stock, 0),
      bajos: items.filter((p) => p.stock > 0 && p.stock <= UMBRAL_BAJO).length,
      agotados: items.filter((p) => p.stock === 0).length,
    };
  });

  ngOnInit(): void {
    this.recargar();
  }

  recargar(): void {
    this.productos.getProductos().subscribe({
      next: (items) => this.lista.set(items),
      error: () => this.mensaje.set('No se pudo cargar el catálogo.'),
    });
  }

  crear(formulario: HTMLFormElement, nombre: string, artista: string, categoria: string, precio: string, stock: string, descripcion: string): void {
    if (this.creando()) return;
    const precioClp = Number(precio);
    const stockNum = Number(stock);
    if (!nombre.trim() || !artista.trim() || !this.categorias.some(c => c === categoria)) {
      this.mensaje.set('Ingresa el nombre, artista o marca y categoría.');
      return;
    }
    if (!/^\d+$/.test(precio) || !Number.isSafeInteger(precioClp)) {
      this.mensaje.set('Ingresa un precio entero en pesos, de 0 o más.');
      return;
    }
    if (!/^\d+$/.test(stock) || stockNum > STOCK_MAXIMO) {
      this.mensaje.set('Ingresa un stock entero entre 0 y 2.147.483.647.');
      return;
    }
    this.creando.set(true);
    this.mensaje.set('');
    this.productos
      .crear({ nombre: nombre.trim(), artistaOMarca: artista.trim(), categoria: categoria as Categoria, precioClp, stock: stockNum, descripcion: descripcion.trim() || undefined })
      .subscribe({
        next: () => {
          formulario.reset();
          this.creando.set(false);
          this.mensaje.set('Producto creado.');
          this.recargar();
        },
        error: (err) => {
          this.creando.set(false);
          this.mensaje.set('No se pudo crear el producto: ' + (err?.status ?? ''));
        },
      });
  }

  crearCupon(formulario: HTMLFormElement, codigo: string, descuentoPct: string, usosMaximos: string, expiraEn: string): void {
    if (this.creandoCupon()) return;
    const codigoLimpio = codigo.trim();
    if (!codigoLimpio) {
      this.mensajeCupon.set('Ingresa el código del cupón.');
      return;
    }
    const pctTexto = descuentoPct.trim();
    const pct = Number(pctTexto);
    if (!/^\d+$/.test(pctTexto) || pct < 1 || pct > 100) {
      this.mensajeCupon.set('Ingresa un porcentaje de descuento entero entre 1 y 100.');
      return;
    }
    const usosTexto = usosMaximos.trim();
    const usos = Number(usosTexto);
    if (!/^\d+$/.test(usosTexto) || usos < 1 || usos > STOCK_MAXIMO) {
      this.mensajeCupon.set('Ingresa los usos máximos como un entero entre 1 y 2.147.483.647.');
      return;
    }
    const fecha = new Date(expiraEn);
    if (Number.isNaN(fecha.getTime()) || fecha.getTime() <= Date.now()) {
      this.mensajeCupon.set('Ingresa una fecha de expiración futura.');
      return;
    }
    this.creandoCupon.set(true);
    this.mensajeCupon.set('');
    this.cupones
      .crear({ codigo: codigoLimpio, descuentoPct: pct, usosMaximos: usos, expiraEn: fecha.toISOString() })
      .subscribe({
        next: () => {
          formulario.reset();
          this.creandoCupon.set(false);
          this.mensajeCupon.set(`Cupón ${codigoLimpio} creado.`);
        },
        error: (err) => {
          this.creandoCupon.set(false);
          this.mensajeCupon.set(
            err?.status === 409
              ? `Ya existe un cupón con el código ${codigoLimpio}.`
              : 'No se pudo crear el cupón' + (err?.status ? `: ${err.status}` : '.'),
          );
        },
      });
  }

  editarStock(id: string): void {
    this.confirmando.set(null);
    this.mensaje.set('');
    this.editando.set(id);
  }

  guardarStock(p: Producto, valor: string): void {
    if (this.guardando()) return;
    const texto = valor.trim();
    const nuevo = Number(texto);
    if (!/^\d+$/.test(texto) || nuevo > STOCK_MAXIMO) {
      this.mensaje.set('El stock debe ser un entero entre 0 y 2.147.483.647.');
      return;
    }
    this.guardando.set(true);
    // El PUT reemplaza el producto completo: se relee justo antes para no pisar
    // cambios ajenos con la copia vieja de la fila. El backend no tiene CAS, así
    // que una escritura concurrente entre esta lectura y el PUT aún puede ganar.
    this.productos.getProductos().subscribe({
      next: (items) => {
        const fresco = items.find((i) => i.id === p.id);
        if (!fresco) {
          this.guardando.set(false);
          this.editando.set(null);
          this.mensaje.set('Ese producto ya no está en el catálogo.');
          this.recargar();
          return;
        }
        if (fresco.stock !== p.stock) {
          this.guardando.set(false);
          this.editando.set(null);
          this.mensaje.set(`El stock cambió mientras editabas (ahora ${fresco.stock}). Revisa e intenta de nuevo.`);
          this.recargar();
          return;
        }
        this.productos.actualizar(fresco.id, { ...fresco.raw, stock: nuevo }).subscribe({
          next: () => {
            this.guardando.set(false);
            this.editando.set(null);
            this.mensaje.set('Stock actualizado.');
            this.recargar();
          },
          error: (err) => {
            this.guardando.set(false);
            this.mensaje.set('No se pudo actualizar el stock: ' + (err?.status ?? ''));
          },
        });
      },
      error: () => {
        this.guardando.set(false);
        this.mensaje.set('No se pudo verificar el stock actual. Intenta de nuevo.');
      },
    });
  }

  eliminar(id: string): void {
    this.confirmando.set(null);
    this.productos.eliminar(id).subscribe({
      next: () => {
        this.mensaje.set('Producto eliminado.');
        this.recargar();
      },
      error: (err) => this.mensaje.set('No se pudo eliminar: ' + (err?.status ?? '')),
    });
  }
}
