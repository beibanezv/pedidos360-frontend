import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BotonAgregar } from '../core/components/boton-agregar/boton-agregar';
import { ProductoArte } from '../core/components/producto-arte/producto-arte';
import { Ficha } from '../core/components/ficha/ficha';
import { Recomendados } from '../core/components/recomendados/recomendados';
import { Producto, formatPrecio } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';

@Component({
  selector: 'app-home',
  imports: [Ficha, ProductoArte, BotonAgregar, Recomendados, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly productosService = inject(ProductoService);

  protected readonly productos = signal<Producto[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly errorMensaje = signal('');
  // Estanterías curadas: el home orienta, el catálogo completo vive en /catalogo.
  protected readonly paraEmpezar = computed(() =>
    this.productos()
      .filter((p) => p.categoria === 'vinilo' && p.precio <= 20000 && p.stock > 0)
      .slice(0, 4),
  );
  protected readonly equipo = computed(() =>
    this.productos()
      .filter((p) => (p.categoria === 'tornamesa' || p.categoria === 'amplificador') && p.stock > 0)
      .sort((a, b) => a.precio - b.precio)
      .slice(0, 3),
  );
  protected readonly total = computed(() => this.productos().length);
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
