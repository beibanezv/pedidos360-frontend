import { Component, effect, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

import { AuthService } from './core/security/auth.service';
import { CognitoAuthService } from './core/security/cognito-auth.service';
import { CarritoService } from './services/carrito.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly auth = inject(AuthService);
  protected readonly cognito = inject(CognitoAuthService);
  protected readonly carrito = inject(CarritoService);

  constructor() {
    effect(onCleanup => {
      const identidad = this.auth.logueado() ? this.auth.oid() :
        this.cognito.logueadoCognito() ? this.cognito.claimsCognito().sub : null;
      this.carrito.reiniciarContador();
      if (!identidad) return;
      const consulta = this.carrito.obtenerCarrito().subscribe({
        error: () => this.carrito.contadorNoDisponible(),
      });
      onCleanup(() => consulta.unsubscribe());
    });
  }
}
