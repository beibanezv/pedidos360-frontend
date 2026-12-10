import { Component, computed, inject, signal } from '@angular/core';

import { BotonAgregar } from '../core/components/boton-agregar/boton-agregar';
import { ProductoArte } from '../core/components/producto-arte/producto-arte';
import { Producto, formatPrecio } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';

@Component({
  selector: 'app-home',
  imports: [ProductoArte, BotonAgregar],
  templateUrl: './home.html',
})
export class Home {
  private readonly productosService = inject(ProductoService);

  protected readonly productos = signal<Producto[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly errorMensaje = signal('');
  protected readonly categorias = computed(() => [
    ...new Set(this.productos().map((p) => p.etiqueta)),
  ]);
  protected readonly precio = formatPrecio;

  constructor() {
    this.cargarCatalogo();
  }

  cargarCatalogo(): void {
    this.cargando.set(true);
    this.error.set(false);
    this.productosService.getProductos().subscribe({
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