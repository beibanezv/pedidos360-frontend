import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Subscription, catchError, exhaustMap, of, take, timeout, timer } from 'rxjs';

import { Producto, formatPrecio } from '../../models/producto';
import { AuthService } from '../../security/auth.service';
import { CognitoAuthService } from '../../security/cognito-auth.service';
import { ExperienciaService } from '../../../services/experiencia.service';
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
  protected readonly estado = signal<'cargando' | 'listo' | 'error'>('cargando');
  protected readonly precio = formatPrecio;

  constructor() {
    effect(onCleanup => {
      const trasDetalle = this.refrescar() > 0;
      if (!this.enSesion()) {
        this.consulta?.unsubscribe();
        this.lista.set([]);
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
        next: productos => {
          if (productos === null) return;
          recibida = true;
          this.lista.set(productos);
          this.estado.set('listo');
        },
        complete: () => {
          if (!recibida) this.estado.set('error');
        },
      });
  }
}
