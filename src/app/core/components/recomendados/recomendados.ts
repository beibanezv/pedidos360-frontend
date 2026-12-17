import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Subscription, catchError, exhaustMap, of, take, timeout, timer } from 'rxjs';

import { CATEGORIA_LABEL, Categoria, Producto, formatPrecio } from '../../models/producto';
import { AuthService } from '../../security/auth.service';
import { CognitoAuthService } from '../../security/cognito-auth.service';
import { CriterioRecomendaciones, ExperienciaService } from '../../../services/experiencia.service';
import { BotonAgregar } from '../boton-agregar/boton-agregar';
import { ProductoArte } from '../producto-arte/producto-arte';

@Component({
  selector: 'app-recomendados',
  imports: [ProductoArte, BotonAgregar],
  templateUrl: './recomendados.html',
  styleUrl: './recomendados.css',
})
export class Recomendados {
  private readonly experiencia = inject(ExperienciaService);
  private readonly auth = inject(AuthService);
  private readonly cognito = inject(CognitoAuthService);
  private consulta?: Subscription;

  /** Cada incremento pide un refresco con sondeo corto (Kafka puede ir un paso atrás). */
  readonly refrescar = input(0);
  readonly consultar = output<Producto>();

  protected readonly enSesion = computed(() => this.auth.logueado() || this.cognito.logueadoCognito());
  protected readonly lista = signal<Producto[]>([]);
  protected readonly criterio = signal<CriterioRecomendaciones | null>(null);
  protected readonly categoria = signal<Categoria | null>(null);
  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly precio = formatPrecio;
  // Sin prometer que todo sea de la categoría: el servidor puede completar la lista.
  protected readonly motivo = computed(() => {
    if (this.estado() !== 'listo' || !this.criterio()) return '';
    if (this.criterio() === 'CATALOGO_GENERAL')
      return 'Sugerencias generales del catálogo para que sigas explorando.';
    const categoria = this.categoria();
    const etiqueta = categoria ? CATEGORIA_LABEL[categoria] : 'una categoría reciente';
    return `A partir de tu actividad reciente, priorizamos ${etiqueta}. También puedes ver sugerencias de otras categorías.`;
  });

  constructor() {
    effect(onCleanup => {
      const trasDetalle = this.refrescar() > 0;
      if (!this.enSesion()) {
        this.consulta?.unsubscribe();
        this.lista.set([]);
        this.criterio.set(null);
        this.categoria.set(null);
        return;
      }
      if (!trasDetalle) this.estado.set('cargando');
      this.buscar(trasDetalle);
      onCleanup(() => this.consulta?.unsubscribe());
    });
  }

  protected actualizar(): void {
    this.estado.set('cargando');
    this.buscar(false);
  }

  private buscar(trasDetalle: boolean): void {
    this.consulta?.unsubscribe();
    const obtener = () => this.experiencia.recomendaciones().pipe(timeout(3500), catchError(() => of(null)));
    let recibida = false;
    this.consulta = (trasDetalle
      ? timer(450, 1350).pipe(take(4), exhaustMap(obtener))
      : obtener()).subscribe({
        next: resultado => {
          if (resultado === null) return;
          recibida = true;
          this.lista.set(resultado.productos);
          this.criterio.set(resultado.criterio);
          this.categoria.set(resultado.categoria ?? null);
          this.estado.set('listo');
        },
        complete: () => {
          if (!recibida) this.estado.set('error');
        },
      });
  }
}
