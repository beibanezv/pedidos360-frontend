import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AuditoriaOrden } from './auditoria-orden';

describe('AuditoriaOrden', () => {
  const ordenId = 'd82295a8-0000-4000-8000-000000000001';

  function montar() {
    TestBed.configureTestingModule({
      imports: [AuditoriaOrden],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(AuditoriaOrden);
    fixture.detectChanges();
    return { fixture, http: TestBed.inject(HttpTestingController) };
  }

  function buscar(elemento: HTMLElement, id: string) {
    elemento.querySelector('input')!.value = id;
    elemento.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('muestra solo los eventos de la orden solicitada sin mostrar datos crudos', () => {
    const { fixture, http } = montar();
    buscar(fixture.nativeElement, ordenId);
    http.expectOne(req => req.url.endsWith('/auditoria') && req.params.get('ordenId') === ordenId).flush([
      { id: 2, routingKey: 'stock.reservado', cuerpo: JSON.stringify({ ordenId, email: 'oculto@ejemplo.test' }), createdAt: null },
      { id: 1, routingKey: 'orden.registrada', cuerpo: JSON.stringify({ ordenId }), createdAt: null },
      { id: 3, routingKey: 'evento.ajeno', cuerpo: JSON.stringify({ otroCampo: ordenId }), createdAt: null },
    ]);
    fixture.detectChanges();
    expect([...fixture.nativeElement.querySelectorAll('code')].map(e => e.textContent))
      .toEqual(['orden.registrada', 'stock.reservado']);
    expect(fixture.nativeElement.textContent).not.toContain('oculto@ejemplo.test');
    http.verify();
  });

  it('evita consultas sin identificador completo y explica una prohibición del servidor', () => {
    const { fixture, http } = montar();
    buscar(fixture.nativeElement, 'd82295a8');
    fixture.detectChanges();
    http.expectNone(req => req.url.endsWith('/auditoria'));
    expect(fixture.nativeElement.textContent).toContain('identificador completo');
    buscar(fixture.nativeElement, ordenId);
    http.expectOne(req => req.url.endsWith('/auditoria')).flush(null, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('requiere una cuenta Admin');
    http.verify();
  });
});
