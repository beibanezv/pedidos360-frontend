import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { Ordenes } from './ordenes';
import { OrdenService } from '../services/orden.service';
import { ExperienciaService } from '../services/experiencia.service';

describe('Mis órdenes', () => {
  it('retiene una orden en revisión y oculta ambas formas de pago', () => {
    const orden = { ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500, requiereRevision: true };
    TestBed.configureTestingModule({
      imports: [Ordenes], providers: [
        provideRouter([]),
        { provide: OrdenService, useValue: { misOrdenes: () => of([orden]) } },
        { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
      ],
    });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.componentInstance.cargarPago('prueba');
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent;
    expect(texto).toContain('No vuelvas a pagar');
    expect(texto).not.toContain('Simular pago');
    expect(texto).not.toContain('Pagar con WebPay');
  });

  it('mantiene bloqueado Webpay mientras se confirma una aprobación', fakeAsync(() => {
    const orden = { ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500 };
    const consultar = jasmine.createSpy().and.returnValue(of(orden));
    TestBed.configureTestingModule({
      imports: [Ordenes], providers: [
        provideRouter([]),
        { provide: OrdenService, useValue: { misOrdenes: () => of([orden]), consultar } },
        { provide: ExperienciaService, useValue: { ultimoPago: () => of({ resultado: 'APROBADO' }) } },
      ],
    });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.componentInstance.cargarPago('prueba');
    tick(10000);
    fixture.detectChanges();
    expect(consultar).toHaveBeenCalledTimes(5);
    expect(fixture.nativeElement.textContent).not.toContain('Pagar con WebPay');
    consultar.and.returnValue(of({ ...orden, estado: 'PAGO_APROBADO' }));
    fixture.componentInstance.actualizarOrden('prueba');
    tick(100);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('PAGO_APROBADO');
    fixture.destroy();
  }));

  for (const resultado of ['APROBADO', 'PENDIENTE', 'RECHAZADO']) {
    it('coordina Webpay y el simulador al recibir ' + resultado, fakeAsync(() => {
      const respuesta = new Subject<{ resultado: string }>();
      const orden = { ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500 };
      const final = resultado === 'APROBADO' ? 'PAGO_APROBADO' :
        resultado === 'PENDIENTE' ? 'PAGO_PENDIENTE' : 'RESERVADA';
      TestBed.configureTestingModule({
        imports: [Ordenes], providers: [
          provideRouter([]),
          { provide: OrdenService, useValue: {
            misOrdenes: () => of([orden]), consultar: () => of({ ...orden, estado: final }),
          } },
          { provide: ExperienciaService, useValue: {
            ultimoPago: () => of(null), pagar: () => respuesta,
          } },
        ],
      });
      const fixture = TestBed.createComponent(Ordenes);
      const el = fixture.nativeElement;
      fixture.componentInstance.cargarPago('prueba');
      fixture.detectChanges();
      expect(el.textContent).toContain('Pagar con WebPay');
      fixture.componentInstance.pagar('prueba', 'APROBACION');
      fixture.detectChanges();
      expect(el.textContent).not.toContain('Pagar con WebPay');
      respuesta.next({ resultado });
      respuesta.complete();
      tick(10000);
      fixture.detectChanges();
      expect(el.textContent.includes('Pagar con WebPay')).toBe(resultado === 'RECHAZADO');
      expect(el.textContent).toContain(final);
      fixture.destroy();
    }));
  }
});
