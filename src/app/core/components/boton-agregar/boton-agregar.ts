import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';

import { Producto } from '../../models/producto';
import { AuthService } from '../../security/auth.service';
import { CognitoAuthService } from '../../security/cognito-auth.service';
import { CarritoService } from '../../../services/carrito.service';

type Estado = 'idle' | 'guardando' | 'ok' | 'error';

@Component({
  selector: 'app-boton-agregar',
  templateUrl: './boton-agregar.html',
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .mensaje { margin: 0; font-size: 12px; color: var(--paper-dim); text-align: right; max-width: 220px; }
    .mensaje.error { color: var(--rust); }
    .boton-reintentar { margin-left: 8px; }
  `,
})
export class BotonAgregar {
  readonly producto = input.required<Producto>();
  readonly variante = input<'card' | 'dialog'>('card');
  readonly agregado = output<Producto>();

  private readonly carrito = inject(CarritoService);
  private readonly auth = inject(AuthService);
  private readonly cognito = inject(CognitoAuthService);
  private readonly router = inject(Router);

  protected readonly estado = signal<Estado>('idle');
  protected readonly mensaje = signal('');
  protected readonly sinStock = computed(() => this.producto().stock < 1);

  agregar(): void {
    // Un segundo clic mientras la primera petición está en vuelo no envía nada.
    if (this.estado() === 'guardando' || this.sinStock()) return;

    const producto = this.producto();
    this.estado.set('guardando');
    this.mensaje.set('');

    if (!this.auth.logueado() && !this.cognito.logueadoCognito()) {
      // Sin sesión: el POST sale sin token y el backend responde 401 genuino.
      this.carrito.agregarInvitado(producto).subscribe({
        next: () => this.router.navigate(['/login']),
        error: (err) => {
          console.error('[carrito] no se pudo agregar el producto', err);
          this.estado.set('idle');
          this.router.navigate(['/login']);
        },
      });
      return;
    }

    this.carrito.agregarItem(producto).subscribe({
      next: () => {
        this.estado.set('ok');
        this.mensaje.set('Agregado al carrito.');
        this.agregado.emit(producto);
      },
      error: (fallo) => {
        this.estado.set('error');
        this.mensaje.set(
          fallo?.status === 503
            ? 'El carrito no está disponible. Inténtalo nuevamente.'
            : 'No se pudo agregar el producto. Inténtalo nuevamente.',
        );
      },
    });
  }

  reintentar(): void {
    if (this.estado() !== 'error') return;
    this.estado.set('idle');
    this.agregar();
  }
}
