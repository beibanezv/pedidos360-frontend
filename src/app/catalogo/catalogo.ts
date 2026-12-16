import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { BotonAgregar } from '../core/components/boton-agregar/boton-agregar';
import { ProductoArte } from '../core/components/producto-arte/producto-arte';
import { Ficha } from '../core/components/ficha/ficha';
import { Recomendados } from '../core/components/recomendados/recomendados';
import { CATEGORIA_LABEL, Categoria, Producto, formatPrecio } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';

@Component({
  selector: 'app-catalogo',
  imports: [Ficha, ProductoArte, BotonAgregar, Recomendados],
  templateUrl: './catalogo.html',
  styleUrl: './catalogo.css',
})
export class Catalogo {
  private readonly productosService = inject(ProductoService);
  private readonly destroy = inject(DestroyRef);

  protected readonly productos = signal<Producto[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly errorMensaje = signal('');
  protected readonly precio = formatPrecio;
  protected readonly categoriaActiva = signal<Categoria | null>(null);
  protected readonly categorias = [
    { valor: null, etiqueta: 'Todos' },
    { valor: 'vinilo', etiqueta: CATEGORIA_LABEL.vinilo },
    { valor: 'tornamesa', etiqueta: CATEGORIA_LABEL.tornamesa },
    { valor: 'audifono', etiqueta: CATEGORIA_LABEL.audifono },
    { valor: 'amplificador', etiqueta: CATEGORIA_LABEL.amplificador },
  ] as const;
  protected readonly productosFiltrados = computed(() => {
    const categoria = this.categoriaActiva();
    return categoria
      ? this.productos().filter((p) => p.categoria === categoria)
      : this.productos();
  });

  constructor() {
    this.cargarCatalogo();
  }

  filtrar(categoria: Categoria | null): void {
    this.categoriaActiva.set(categoria);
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
