import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { BotonAgregar } from '../boton-agregar/boton-agregar';
import { ProductoArte } from '../producto-arte/producto-arte';
import { Producto, formatPrecio } from '../../models/producto';
import { ProductoService } from '../../../services/producto.service';

@Component({
  selector: 'app-ficha',
  imports: [BotonAgregar, ProductoArte],
  templateUrl: './ficha.html',
  styleUrl: './ficha.css',
})
export class Ficha {
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly productosService = inject(ProductoService);
  private readonly destroy = inject(DestroyRef);
  private consultaDetalle?: Subscription;

  protected readonly precio = formatPrecio;
  protected readonly detalle = signal<Producto | null>(null);
  protected readonly cargandoDetalle = signal(false);
  protected readonly detalleError = signal(false);
  readonly revision = signal(0);

  abrir(producto: Producto): void {
    this.consultaDetalle?.unsubscribe();
    this.detalle.set(producto);
    this.detalleError.set(false);
    this.cargandoDetalle.set(true);
    this.dialogo().nativeElement.showModal();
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
}
