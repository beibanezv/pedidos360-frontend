import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { JsonPipe } from '@angular/common';

import { environment } from '../../environments/environment';
import { AuthService, UsuarioLogin } from '../core/security/auth.service';
import { CognitoAuthService } from '../core/security/cognito-auth.service';
import { MetricasPanel } from './metricas-panel';

@Component({
  selector: 'app-cuenta',
  imports: [JsonPipe, MetricasPanel],
  template: `
    <main class="wrap">
      <section class="cuenta">
        @if (!enSesion()) {
          <h1>Mi cuenta</h1>
          <p class="lead">Sin sesión activa. Inicia sesión para ver tus datos.</p>
        } @else {
          <header class="cabecera">
            <p class="eyebrow">Mi cuenta</p>
            <h1>{{ nombreSesion() }}</h1>
            <div class="roles">
              <span class="role-chip">{{ esCognito() ? 'Cognito' : 'Microsoft Entra ID' }}</span>
              @for (rol of rolesSesion(); track rol) {
                <span class="role-chip" [class.admin]="rol === 'Admin'">{{ rol }}</span>
              }
            </div>
          </header>

          <dl class="esenciales">
            <div>
              <dt>Correo</dt>
              <dd>{{ correo() ?? 'Te pediremos un correo al comprar' }}</dd>
            </div>
          </dl>
          @if (esAzure() && auth.roles().includes('Admin')) {
            <app-metricas-panel />
          }

          <details class="tecnico">
            <summary>Detalles de acceso y permisos</summary>

            <dl class="esenciales">
            <div>
              <dt>Identificador</dt>
              <dd class="mono">{{ oidSesion() ?? '-' }}</dd>
            </div>
            <div>
              <dt>Roles</dt>
              <dd>{{ rolesSesion().length ? rolesSesion().join(', ') : 'Sin roles asignados' }}</dd>
            </div>
            <div>
              <dt>Scopes</dt>
              <dd>{{ scopesSesion().length ? scopesSesion().join(', ') : 'Sin scopes' }}</dd>
            </div>
          </dl>
          <p class="lead nota">
            @if (esAzure()) {
              Los roles Cliente/Admin y los scopes Productos.Read / Carrito.ReadWrite llegan
              en el access token de Azure y el Gateway los valida en cada ruta.
            } @else {
              Sesión Cognito válida (JWT del User Pool). Cognito no emite roles ni scopes de
              Azure: el authorizer del Gateway la acepta como comprador.
            }
          </p>

            <h3>Respuesta de ms-login (GET /login/me)</h3>
            @if (perfil()) {
              <table class="claims">
                <tbody>
                  <tr><th>oid</th><td>{{ perfil()!.oid }}</td></tr>
                  <tr><th>nombre</th><td>{{ perfil()!.nombre }}</td></tr>
                  <tr><th>correo</th><td>{{ perfil()!.correo }}</td></tr>
                  <tr><th>roles</th><td>{{ perfil()!.roles | json }}</td></tr>
                  <tr><th>scopes</th><td>{{ perfil()!.scopes | json }}</td></tr>
                </tbody>
              </table>
            } @else if (errorPerfil()) {
              <p class="lead">ms-login no alcanzable (GET /login/me falló).</p>
            } @else {
              <p class="lead">Consultando a ms-login.</p>
            }

            @if (esCognito()) { <p>Pool de Cognito · {{ poolId }}</p> }
          </details>
        }
      </section>
    </main>
  `,
  styles: `
    .cabecera { border-bottom: 1px solid var(--hair); padding-bottom: 20px; margin-bottom: 24px; }
    .eyebrow {
      font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.14em;
      text-transform: uppercase; color: var(--sage); margin: 0 0 8px;
    }
    h1 { margin-bottom: 12px; }
    .esenciales {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px;
      background: var(--hair); border: 1px solid var(--hair); margin: 0 0 16px;
    }
    .esenciales > div { background: var(--ink); padding: 14px 16px; display: grid; gap: 4px; }
    dt { font-family: 'IBM Plex Mono', monospace; font-size: 11px; letter-spacing: 0.05em; color: var(--sage); }
    dd { margin: 0; font-size: 14px; word-break: break-word; }
    .mono { font-family: 'IBM Plex Mono', monospace; font-size: 12px; }
    .nota { margin-bottom: 0; }
    .tecnico { margin-top: 28px; border-top: 1px solid var(--hair); padding-top: 16px; }
    summary {
      cursor: pointer; color: var(--copper); font-family: 'IBM Plex Mono', monospace;
      font-size: 12px; letter-spacing: 0.05em;
    }
    .tecnico h3 { font-size: 14px; margin: 20px 0 4px; }
    @media (max-width: 520px) { .esenciales { grid-template-columns: 1fr; } }
  `,
})
export class Cuenta implements OnInit {
  protected readonly auth = inject(AuthService);
  protected readonly cognito = inject(CognitoAuthService);
  protected readonly poolId = environment.cognito.userPoolId;
  protected readonly enSesion = computed(() => this.auth.logueado() || this.cognito.logueadoCognito());
  protected readonly esAzure = computed(() => this.auth.logueado());
  protected readonly esCognito = computed(() => !this.auth.logueado() && this.cognito.logueadoCognito());
  protected readonly nombreSesion = computed(() =>
    this.auth.logueado() ? this.auth.nombre() : this.cognito.nombreCognito(),
  );
  protected readonly rolesSesion = computed(() => (this.auth.logueado() ? this.auth.roles() : []));
  protected readonly scopesSesion = computed(() => (this.auth.logueado() ? this.auth.scopes() : []));
  protected readonly oidSesion = computed(() =>
    this.auth.logueado() ? this.auth.oid() : this.cognito.claimsCognito().sub,
  );
  protected readonly correo = computed(() => {
    const fuente = this.auth.logueado() ? this.auth.claims() : this.cognito.claimsCognito();
    const valor = fuente['email'] ?? fuente['preferred_username'];
    return typeof valor === 'string' ? valor : null;
  });
  protected readonly perfil = signal<UsuarioLogin | null>(null);
  protected readonly errorPerfil = signal(false);

  ngOnInit(): void {
    // Con cualquier sesión (Azure o Cognito) el interceptor adjunta el token
    // y ms-login responde 200; sin sesión no se llama.
    if (this.auth.logueado() || this.cognito.logueadoCognito()) {
      this.auth.perfilLogin().subscribe({
        next: (p) => this.perfil.set(p),
        error: () => this.errorPerfil.set(true),
      });
    }
  }
}
