import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import { ExperienciaService } from '../services/experiencia.service';

const MAX_REINTENTOS = 3;
// El broadcast de EventBridge corre una vez por minuto; 8 s cerraba el panel entre envíos.
const ESPERA_DATOS_MS = 90_000;

const MEDIDAS = [
  { clave: 'vistasProducto', etiqueta: 'Fichas consultadas' },
  { clave: 'productosAgregados', etiqueta: 'Veces que se agregó al carrito' },
  { clave: 'pagosAprobados', etiqueta: 'Pagos aprobados' },
  { clave: 'alertasAntifraude', etiqueta: 'Intentos de pago bloqueados' },
] as const;
type Metricas = Record<typeof MEDIDAS[number]['clave'], number>;

@Component({
  selector: 'app-metricas-panel',
  template: `
    <section aria-labelledby="metricas-titulo">
      <h2 id="metricas-titulo">Actividad en vivo</h2>
      <p class="lead">Actividad de toda la tienda en las últimas 24 horas · Actualización cada minuto</p>
      @if (metricas(); as datos) {
        <dl>
          @for (medida of medidas; track medida.clave) {
            <div><dt>{{ medida.etiqueta }}</dt><dd>{{ datos[medida.clave] }}</dd></div>
          }
        </dl>
        <p class="lectura">Las consultas y adiciones cuentan acciones repetidas. Los bloqueos son intentos, no personas.</p>
        <p class="lectura">Última lectura a las {{ ultimaLectura() }}.</p>
      }
      @if (habilitado) {
        <div class="conexion">
          <p class="lead" role="status">{{ estado() }}</p>
          @if (!conectado() && !conectando()) {
            <button type="button" class="btn-ghost" (click)="conectar()">Conectar panel</button>
          }
        </div>
      } @else {
        <p class="lead">La conexión en vivo aún no está habilitada en este entorno.</p>
      }
    </section>
  `,
  styles: `
    section { margin-block: 28px; padding-block: 20px; border-block: 1px solid var(--hair); }
    section > .lead { margin-top: 6px; }
    dl { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,180px),1fr)); gap: 12px; margin: 22px 0; }
    dl > div { display: flex; flex-direction: column-reverse; justify-content: flex-end;
      padding: 20px; background: var(--panel); border: 1px solid var(--hair); border-radius: 6px; }
    dt, .lectura { font-size: 14px; line-height: 1.5; color: var(--paper-dim); }
    dd { margin: 0 0 12px; color: var(--copper); font: 32px 'IBM Plex Mono', monospace; }
    .conexion { margin-top: 16px; display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; }
    .conexion p { margin: 0; }
  `,
})
export class MetricasPanel {
  private readonly servicio = inject(ExperienciaService);
  private readonly destroy = inject(DestroyRef);
  private socket?: WebSocket;
  private espera?: ReturnType<typeof setTimeout>;
  private intento = 0;
  private reintentos = 0;
  protected readonly ultimaLectura = signal('');
  protected readonly medidas = MEDIDAS;
  protected readonly habilitado = !!environment.metricasWsUrl;
  protected readonly metricas = signal<Metricas | null>(null);
  protected readonly estado = signal('Panel desconectado.');
  protected readonly conectando = signal(false);
  protected readonly conectado = signal(false);

  constructor() {
    this.destroy.onDestroy(() => this.desconectar());
    this.conectar();
  }

  conectar(): void {
    if (!this.habilitado || this.conectado() || this.conectando()) return;
    this.reintentos = 0;
    this.abrirConexion();
  }

  private abrirConexion(): void {
    clearTimeout(this.espera);
    const intento = ++this.intento;
    this.conectando.set(true);
    this.estado.set(environment.useGateway ? 'Conectando. Los datos se actualizan cada minuto.' : 'Conectando…');
    this.servicio.ticketMetricas().pipe(timeout(8000), takeUntilDestroyed(this.destroy)).subscribe({
      next: ({ ticket }) => {
        if (intento !== this.intento) return;
        try {
          const gateway = environment.useGateway;
          const url = environment.metricasWsUrl + (gateway ? '?ticket=' + encodeURIComponent(ticket) : '');
          const socket = new WebSocket(url);
          this.socket = socket;
          this.esperarDatos();
          socket.onopen = () => {
            if (this.socket === socket) socket.send(gateway ? JSON.stringify({ action: 'suscribir' }) : ticket);
          };
          socket.onmessage = event => {
            if (this.socket !== socket) return;
            try {
              const datos: Metricas = JSON.parse(event.data);
              if (!datos || !MEDIDAS.every(({ clave }) => Number.isSafeInteger(datos[clave]) && datos[clave] >= 0)) {
                throw new Error();
              }
              this.metricas.set(datos);
              this.ultimaLectura.set(new Date().toLocaleTimeString('es-CL'));
              this.reintentos = 0;
              this.conectando.set(false);
              this.conectado.set(true);
              this.estado.set('Recibiendo datos en vivo.');
              this.esperarDatos();
            } catch {
              this.fallo('No se pudieron leer las métricas.');
            }
          };
          socket.onclose = () => {
            if (this.socket === socket) this.fallo('La conexión se cerró.');
          };
          socket.onerror = () => {
            if (this.socket === socket) this.fallo('No se pudo conectar con las métricas.');
          };
        } catch {
          this.fallo('No se pudo abrir el panel. Intenta de nuevo.');
        }
      },
      error: () => {
        if (intento === this.intento) this.fallo('No se pudo autorizar el panel. Revisa tu sesión e intenta de nuevo.');
      },
    });
  }

  desconectar(): void {
    this.reintentos = 0;
    this.cerrar('Panel desconectado.');
  }

  private fallo(mensaje: string): void {
    this.reintentos++;
    const agotado = this.reintentos >= MAX_REINTENTOS;
    this.cerrar(agotado
      ? 'Se agotaron los reintentos. Pulsa «Conectar panel» para volver a intentar.'
      : mensaje + ' Reintentando…', agotado);
    // La sesión del ticket dura 5 min: al vencer, se pide otro y se retoma sin que el usuario haga nada.
    if (!agotado) {
      this.conectando.set(true);
      this.espera = setTimeout(() => this.abrirConexion(), 1000);
    }
  }

  private esperarDatos(): void {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.fallo('No llegaron datos.'), ESPERA_DATOS_MS);
  }

  private cerrar(mensaje: string, limpiar = true): void {
    this.intento++;
    clearTimeout(this.espera);
    const socket = this.socket;
    this.socket = undefined;
    socket?.close();
    this.conectando.set(false);
    this.conectado.set(false);
    if (limpiar) this.metricas.set(null);
    this.estado.set(mensaje);
  }
}
