import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { BotonAgregar } from '../core/components/boton-agregar/boton-agregar';
import { ProductoArte } from '../core/components/producto-arte/producto-arte';
import { Recomendados } from '../core/components/recomendados/recomendados';
import { Producto, formatPrecio } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';

@Component({
  selector: 'app-catalogo',
  imports: [ProductoArte, BotonAgregar, Recomendados],
  templateUrl: './catalogo.html',
  styleUrl: './catalogo.css',
})
export class Catalogo {
  private readonly productosService = inject(ProductoService);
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
  protected readonly revision = signal(0);

  constructor() {
    this.cargarCatalogo();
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
          this.revision.update(n => n + 1);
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
