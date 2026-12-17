import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { Ordenes } from './ordenes';
import { OrdenService } from '../services/orden.service';
import { ExperienciaService } from '../services/experiencia.service';
import { ProductoService } from '../services/producto.service';

const productos = { provide: ProductoService, useValue: { getProductos: () => of([]) } };

describe('Mis órdenes', () => {
  for (const resultado of ['APROBADO', 'PENDIENTE', 'ERROR', 'SIN_PAGO']) {
    it('espera la consulta inicial antes de mostrar Webpay: ' + resultado, fakeAsync(() => {
      const inicial = new Subject<{ resultado: string } | null>();
      const orden = { ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500 };
      const ultimoPago = jasmine.createSpy().and.returnValues(inicial, of(null));
      TestBed.configureTestingModule({
        imports: [Ordenes], providers: [
          provideRouter([]), productos,
          { provide: OrdenService, useValue: {
            misOrdenes: () => of([orden]), consultar: () => of(orden),
          } },
          { provide: ExperienciaService, useValue: { ultimoPago } },
        ],
      });
      const fixture = TestBed.createComponent(Ordenes);
      const el = fixture.nativeElement;
      fixture.detectChanges();
      expect(el.textContent).not.toContain('Pagar con WebPay');
      expect(ultimoPago).toHaveBeenCalledOnceWith('prueba');
      if (resultado === 'ERROR') inicial.error(new Error('503'));
      else inicial.next(resultado === 'SIN_PAGO' ? null : { resultado });
      inicial.complete();
      tick(10000);
      fixture.detectChanges();
      expect(el.textContent.includes('Pagar con WebPay')).toBe(resultado === 'SIN_PAGO');
      if (resultado === 'ERROR') {
        const boton = el.querySelector('article > button');
        expect(boton?.textContent).toContain('Consultar estado');
        boton?.click();
        fixture.detectChanges();
        expect(el.textContent).toContain('Pagar con WebPay');
      }
      fixture.destroy();
    }));
  }

  it('retiene una orden en revisión y oculta ambas formas de pago', () => {
    const orden = { ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500, requiereRevision: true };
    TestBed.configureTestingModule({
      imports: [Ordenes], providers: [
        provideRouter([]), productos,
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
        provideRouter([]), productos,
        { provide: OrdenService, useValue: { misOrdenes: () => of([orden]), consultar } },
        { provide: ExperienciaService, useValue: { ultimoPago: () => of({ resultado: 'APROBADO' }) } },
      ],
    });
    const fixture = TestBed.createComponent(Ordenes);
    tick(10000);
    fixture.detectChanges();
    expect(consultar).toHaveBeenCalledTimes(5);
    expect(fixture.nativeElement.textContent).not.toContain('Pagar con WebPay');
    consultar.and.returnValue(of({ ...orden, estado: 'PAGO_APROBADO' }));
    fixture.componentInstance.actualizarOrden('prueba');
    tick(100);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Pagada');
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
          provideRouter([]), productos,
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
      fixture.detectChanges();
      expect(el.textContent).toContain('Pagar con WebPay');
      const panel = el.querySelector('details.simulador') as HTMLDetailsElement;
      panel.open = true;
      const selector = panel.querySelector('select')!;
      selector.value = 'RECHAZO';
      panel.querySelector('button')!.click();
      fixture.detectChanges();
      expect(el.textContent).not.toContain('Pagar con WebPay');
      expect(panel.querySelector('button')?.disabled).toBeTrue();
      respuesta.next({ resultado });
      respuesta.complete();
      tick(10000);
      fixture.detectChanges();
      if (resultado === 'RECHAZADO') {
        expect(el.querySelector('details.simulador')).toBe(panel);
        expect(panel.open).toBeTrue();
        expect(panel.querySelector('select')?.value).toBe('RECHAZO');
      }
      expect(el.textContent.includes('Pagar con WebPay')).toBe(resultado === 'RECHAZADO');
      expect(el.textContent).toContain(resultado === 'APROBADO' ? 'Pagada' :
        resultado === 'PENDIENTE' ? 'Pago en verificación' : 'Pendiente de pago');
      fixture.destroy();
    }));
  }

  it('muestra el nombre y la cantidad de lo comprado en cada orden', () => {
    const orden = {
      ordenId: 'prueba', estado: 'REGISTRADA', totalClp: 31980,
      itemsJson: JSON.stringify([{ productoId: 'p1', cantidad: 2, precioUnitarioClp: 15990 }]),
    };
    TestBed.configureTestingModule({
      imports: [Ordenes], providers: [
        provideRouter([]),
        { provide: ProductoService, useValue: { getProductos: () => of([{ id: 'p1', titulo: 'Costera EP' }]) } },
        { provide: OrdenService, useValue: { misOrdenes: () => of([orden]) } },
        { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
      ],
    });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.detectChanges();
    const items: HTMLElement = fixture.nativeElement.querySelector('.orden-items');
    expect(items.textContent).toContain('Costera EP');
    expect(items.textContent).toContain('2');
    fixture.destroy();
  });

  it('no rompe la lista si itemsJson viene mal formado', () => {
    const orden = { ordenId: 'prueba', estado: 'REGISTRADA', totalClp: 1500, itemsJson: '{roto' };
    TestBed.configureTestingModule({
      imports: [Ordenes], providers: [
        provideRouter([]), productos,
        { provide: OrdenService, useValue: { misOrdenes: () => of([orden]) } },
        { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
      ],
    });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('prueba');
    expect(fixture.nativeElement.querySelector('.orden-items')).toBeNull();
    fixture.destroy();
  });

  it('cancela solo una reserva confirmada por el usuario y retira el pago', () => {
    const orden = { ordenId: 'reserva', estado: 'RESERVADA', totalClp: 20000 };
    const cancelar = jasmine.createSpy().and.returnValue(of({ estado: 'CANCELADA' }));
    TestBed.configureTestingModule({ imports: [Ordenes], providers: [
      provideRouter([]), productos,
      { provide: OrdenService, useValue: { misOrdenes: () => of([orden]), cancelar } },
      { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
    ] });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.detectChanges();
    const pulsar = (texto: string) => {
      const botones = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
      botones.find(b => b.textContent?.trim() === texto)!.click();
      fixture.detectChanges();
    };
    pulsar('Cancelar orden');
    expect(cancelar).not.toHaveBeenCalled();
    pulsar('Sí, cancelar orden');
    expect(cancelar).toHaveBeenCalledOnceWith('reserva');
    expect(fixture.nativeElement.textContent).toContain('Cancelada');
    expect(fixture.nativeElement.textContent).not.toContain('Pagar con WebPay');
  });

  // El seguimiento solo puede afirmar el estado actual del contrato: el DTO
  // no trae fechas de transición ni estados de envío/entrega.
  for (const caso of [
    { estado: 'REGISTRADA', texto: 'Aún no se confirma la reserva de stock' },
    { estado: 'PAGO_PENDIENTE', texto: 'antes de intentar otro pago' },
    { estado: 'PAGO_APROBADO', texto: 'la orden está pagada' },
    { estado: 'CANCELADA', texto: 'está cancelada y no admite pagos' },
    { estado: 'EXPIRADA', texto: 'La reserva expiró' },
    { estado: 'SIN_STOCK', texto: 'No se pudo reservar stock' },
    { estado: 'EJEMPLO_DESCONOCIDO', texto: 'Estado actual registrado por el sistema' },
  ]) {
    it('seguimiento sin cronología inventada para ' + caso.estado, () => {
      const orden = {
        ordenId: 'prueba', estado: caso.estado, totalClp: 1500,
        createdAt: '2024-01-15T12:00:00.000Z', itemsJson: '[]',
      };
      TestBed.configureTestingModule({ imports: [Ordenes], providers: [
        provideRouter([]), productos,
        { provide: OrdenService, useValue: { misOrdenes: () => of([orden]) } },
        { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
      ] });
      const fixture = TestBed.createComponent(Ordenes);
      fixture.detectChanges();
      const texto = fixture.nativeElement.textContent as string;
      const seguimiento: HTMLElement = fixture.nativeElement.querySelector('.seguimiento');
      expect(seguimiento).not.toBeNull();
      expect(seguimiento.textContent).toContain('Seguimiento');
      expect(seguimiento.textContent).toContain(caso.texto);
      // createdAt es solo la fecha de registro, etiquetada como tal.
      expect(seguimiento.textContent).toContain('Registrada el');
      expect(texto).not.toContain('Reserva vigente hasta');
      expect(texto).not.toContain('Pagar con WebPay');
      for (const inventado of ['Enviada', 'Entregada', 'Despachada']) {
        expect(texto).not.toContain(inventado);
      }
      fixture.destroy();
    });
  }

  it('una reserva vigente muestra su vigencia y mantiene Webpay', () => {
    const orden = {
      ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500,
      createdAt: '2024-01-15T12:00:00.000Z', itemsJson: '[]',
      reservaExpiraEn: new Date(Date.now() + 3600_000).toISOString(),
    };
    TestBed.configureTestingModule({ imports: [Ordenes], providers: [
      provideRouter([]), productos,
      { provide: OrdenService, useValue: { misOrdenes: () => of([orden]) } },
      { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
    ] });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.detectChanges();
    const seguimiento: HTMLElement = fixture.nativeElement.querySelector('.seguimiento');
    expect(seguimiento.textContent).toContain('espera el pago');
    expect(seguimiento.textContent).toContain('Reserva vigente hasta');
    expect(seguimiento.textContent).toContain('Registrada el');
    expect(fixture.nativeElement.textContent).toContain('Pagar con WebPay');
    fixture.destroy();
  });

  it('una reserva vencida no se muestra vigente ni ofrece pago', () => {
    const orden = {
      ordenId: 'prueba', estado: 'RESERVADA', totalClp: 1500,
      createdAt: '2024-01-15T12:00:00.000Z', itemsJson: '[]',
      reservaExpiraEn: '2024-01-15T13:00:00.000Z',
    };
    TestBed.configureTestingModule({ imports: [Ordenes], providers: [
      provideRouter([]), productos,
      { provide: OrdenService, useValue: { misOrdenes: () => of([orden]) } },
      { provide: ExperienciaService, useValue: { ultimoPago: () => of(null) } },
    ] });
    const fixture = TestBed.createComponent(Ordenes);
    fixture.detectChanges();
    const texto = fixture.nativeElement.textContent as string;
    expect(texto).toContain('La reserva venció');
    expect(texto).not.toContain('Reserva vigente hasta');
    expect(texto).not.toContain('Pagar con WebPay');
    fixture.destroy();
  });
});
