import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout } from 'rxjs';

import { environment } from '../../environments/environment';

interface EventoAuditoria {
  id: number;
  routingKey: string;
  cuerpo: string;
  createdAt: string | null;
}

@Component({
  selector: 'app-auditoria-orden',
  imports: [DatePipe],
  template: `
    <section aria-labelledby="auditoria-titulo">
      <h2 id="auditoria-titulo">Eventos de una orden</h2>
      <p>Busca el identificador completo que aparece en el seguimiento de la orden.</p>
      <form class="login-form" (submit)="$event.preventDefault(); buscar(ordenId.value)">
        <label class="campo">
          <span>Identificador de la orden</span>
          <input #ordenId type="text" autocomplete="off" spellcheck="false" />
        </label>
        <button class="btn-ghost" type="submit" [disabled]="cargando()">Buscar eventos</button>
      </form>
      @if (mensaje()) { <p role="status">{{ mensaje() }}</p> }
      @if (eventos().length) {
        <p>Eventos guardados por Auditoría desde RabbitMQ, del más antiguo al más reciente.</p>
        <ol>
          @for (evento of eventos(); track evento.id) {
            <li>
              <code>{{ evento.routingKey }}</code>
              @if (evento.createdAt) { <span> · Registrado el {{ evento.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}</span> }
            </li>
          }
        </ol>
      }
    </section>
  `,
  styles: `
    section { margin-block: 30px; }
    ol { display: grid; gap: 12px; padding-inline-start: 22px; }
    code { overflow-wrap: anywhere; }
  `,
})
export class AuditoriaOrden {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly base = environment.useGateway ? environment.apiUrl : environment.auditoriaUrl;
  protected readonly eventos = signal<Omit<EventoAuditoria, 'cuerpo'>[]>([]);
  protected readonly cargando = signal(false);
  protected readonly mensaje = signal('');

  protected buscar(valor: string): void {
    if (this.cargando()) return;
    this.eventos.set([]);
    const ordenId = valor.trim().toLowerCase();
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ordenId)) {
      this.mensaje.set('Ingresa el identificador completo de la orden.');
      return;
    }
    this.cargando.set(true);
    this.mensaje.set('Consultando Auditoría…');
    this.http.get<EventoAuditoria[]>(this.base + '/auditoria', { params: { ordenId } })
      .pipe(timeout(8000), takeUntilDestroyed(this.destroy))
      .subscribe({
        next: respuesta => {
          const eventos = respuesta.filter(e => this.pertenece(e.cuerpo, ordenId))
            .map(({ id, routingKey, createdAt }) => ({ id, routingKey, createdAt }))
            .sort((a, b) => a.id - b.id);
          this.eventos.set(eventos);
          this.cargando.set(false);
          this.mensaje.set(eventos.length ? '' : 'Auditoría todavía no tiene eventos para esta orden.');
        },
        error: e => {
          this.cargando.set(false);
          this.mensaje.set(e?.status === 403
            ? 'La consulta requiere una cuenta Admin.'
            : 'No se pudo consultar Auditoría. Intenta nuevamente.');
        },
      });
  }

  private pertenece(cuerpo: string, ordenId: string): boolean {
    // El endpoint busca coincidencias de texto. Solo mostramos la orden del evento.
    try {
      const valor = JSON.parse(cuerpo)?.ordenId;
      return typeof valor === 'string' && valor.toLowerCase() === ordenId;
    } catch {
      return false;
    }
  }
}
