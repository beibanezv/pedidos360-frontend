import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';

import { Carrito } from './carrito';
import { OrdenDTO } from '../core/models/orden';
import { CarritoService } from '../services/carrito.service';
import { CuponService } from '../services/cupon.service';
import { ProductoService } from '../services/producto.service';
import { OrdenService } from '../services/orden.service';
import { AuthService } from '../core/security/auth.service';
import { CognitoAuthService } from '../core/security/cognito-auth.service';

const checkoutOk = {
  carritoId: 'c-1',
  usuarioId: 'u-1',
  itemsComprados: 1,
  totalClp: 18990,
  estado: 'checkout_ok',
  ordenId: 'o-1',
};

describe('Carrito (checkout C2)', () => {
  let checkout: jasmine.Spy;
  let consultar: jasmine.Spy;
  let navegar: jasmine.Spy;
  let validarCupon: jasmine.Spy;
  const oid = signal<string | null>('u-1');
  const itemConPrecio = {
    id: 'i-1', carritoId: 'c-1', productoId: 'p-1', cantidad: 1, precioUnitarioClp: 19990,
  };
  const cuponValido = { codigo: 'DEMO10', descuentoPct: 15, valido: true, motivo: null };

  function configurar(
    consulta: Observable<OrdenDTO> = NEVER,
    items: typeof itemConPrecio[] = [],
  ): Carrito {
    TestBed.resetTestingModule();
    oid.set('u-1');
    checkout = jasmine.createSpy('checkout').and.returnValue(of(checkoutOk));
    consultar = jasmine.createSpy('consultar').and.returnValue(consulta);
    validarCupon = jasmine.createSpy('validarCupon').and.returnValue(of(cuponValido));
    TestBed.configureTestingModule({
      imports: [Carrito],
      providers: [
        provideRouter([]),
        {
          provide: CarritoService,
          useValue: {
            obtenerCarrito: () => of({ id: 'c-1', usuarioId: 'u-1', createdAt: '', items }),
            checkout: checkout,
            actualizarCantidad: () => of(undefined),
            eliminarItem: () => of(undefined),
          },
        },
        { provide: CuponService, useValue: { validar: validarCupon } },
        { provide: ProductoService, useValue: { getProductos: () => of([]) } },
        { provide: OrdenService, useValue: { consultar: consultar } },
        {
          provide: AuthService,
          useValue: {
            asegurarClaims: () => Promise.resolve(),
            claims: () => ({ email: 'cliente@pedidos360.cl' }),
            oid: () => oid(),
            logueado: () => oid() !== null,
            nombre: () => 'Cliente',
            roles: () => [],
            perfiles: () => of(null),
            perfilLogin: () => of(null),
          },
        },
        { provide: CognitoAuthService, useValue: { logueadoCognito: () => false, claimsCognito: () => ({}) } },
      ],
    });
    navegar = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
    const fixture = TestBed.createComponent(Carrito);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('un doble clic genera una sola orden mientras el registro está pendiente', async () => {
    const componente = configurar();

    await componente.finalizarCompra();
    await componente.finalizarCompra();

    expect(checkout).toHaveBeenCalledTimes(1);
    expect((componente as any).registrando()).toBeTrue();
    expect((componente as any).ordenId()).toBe('o-1');
  });

  it('navega al pago al confirmar Órdenes la reserva', fakeAsync(() => {
    const orden = {
      ordenId: 'o-1', usuarioId: 'u-1', totalClp: 17990, estado: 'REGISTRADA',
      itemsJson: '[]', createdAt: '',
    };
    const componente = configurar(of(orden));
    consultar.and.returnValues(of(orden), of({ ...orden, estado: 'RESERVADA' }));

    void componente.finalizarCompra();
    flushMicrotasks();
    tick(0);
    expect((componente as any).registrando()).toBeTrue();

    expect(navegar).not.toHaveBeenCalled();
    tick(850);
    expect(navegar).toHaveBeenCalledWith(['/pago', 'o-1'], {
      replaceUrl: true,
    });
  }));

  it('no navega al pago si la reserva requiere revisión', fakeAsync(() => {
    const componente = configurar(of({
      ordenId: 'o-1', usuarioId: 'u-1', totalClp: 17990, estado: 'RESERVADA',
      requiereRevision: true, itemsJson: '[]', createdAt: '',
    }));

    void componente.finalizarCompra();
    flushMicrotasks();
    tick(0);

    expect(navegar).not.toHaveBeenCalled();
    expect((componente as any).mensaje()).toContain('Mis órdenes');
  }));

  it('informa falta de stock sin navegar al pago', fakeAsync(() => {
    const componente = configurar(of({
      ordenId: 'o-1', usuarioId: 'u-1', totalClp: 17990, estado: 'SIN_STOCK',
      itemsJson: '[]', createdAt: '',
    }));

    void componente.finalizarCompra();
    flushMicrotasks();
    tick(0);
    expect(navegar).not.toHaveBeenCalled();
    expect((componente as any).mensaje()).toContain('falta de stock');
    expect((componente as any).registrando()).toBeFalse();
  }));

  it('un 409 por stock informa el problema sin vaciar la vista', async () => {
    TestBed.resetTestingModule();
    checkout = jasmine.createSpy('checkout').and.returnValue(throwError(() => ({ status: 409 })));
    TestBed.configureTestingModule({
      imports: [Carrito],
      providers: [
        provideRouter([]),
        {
          provide: CarritoService,
          useValue: {
            obtenerCarrito: () => of({ id: 'c-1', usuarioId: 'u-1', createdAt: '', items: [] }),
            checkout: checkout,
            actualizarCantidad: () => of(undefined),
            eliminarItem: () => of(undefined),
          },
        },
        {
          provide: CuponService,
          useValue: { validar: jasmine.createSpy('validarCupon').and.returnValue(of(cuponValido)) },
        },
        { provide: ProductoService, useValue: { getProductos: () => of([]) } },
        { provide: OrdenService, useValue: { consultar: () => NEVER } },
        {
          provide: AuthService,
          useValue: {
            asegurarClaims: () => Promise.resolve(),
            claims: () => ({ email: 'cliente@pedidos360.cl' }),
            oid: () => oid(),
            logueado: () => true,
            nombre: () => 'Cliente',
            roles: () => [],
            perfiles: () => of(null),
            perfilLogin: () => of(null),
          },
        },
        { provide: CognitoAuthService, useValue: { logueadoCognito: () => false, claimsCognito: () => ({}) } },
      ],
    });
    const fixture = TestBed.createComponent(Carrito);
    fixture.detectChanges();

    await fixture.componentInstance.finalizarCompra();

    expect((fixture.componentInstance as any).error()).toContain('stock');
    expect((fixture.componentInstance as any).registrando()).toBeFalse();
  });

  it('valida un cupón válido y descuenta floor(subtotal*pct/100)', () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    componente.textoCupon.set(' DEMO10 ');

    componente.aplicarCupon();

    expect(validarCupon).toHaveBeenCalledOnceWith('DEMO10');
    expect(componente.cuponVigente().descuentoPct).toBe(15);
    expect(componente.total()).toBe(19990);
    expect(componente.descuento()).toBe(2998); // floor(19990*15/100)
    expect(componente.totalFinal()).toBe(16992);
    expect(componente.cuponError()).toBe('');
  });

  it('un cupón inválido muestra el motivo del backend y no descuenta', () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    validarCupon.and.returnValue(of({ codigo: 'VIEJO', descuentoPct: 0, valido: false, motivo: 'Cupón expirado' }));
    componente.textoCupon.set('VIEJO');

    componente.aplicarCupon();

    expect(componente.cuponError()).toContain('Cupón expirado');
    expect(componente.cuponVigente()).toBeNull();
    expect(componente.descuento()).toBe(0);
    expect(componente.totalFinal()).toBe(19990);
  });

  it('un error HTTP al validar no aplica descuento y pide reintentar', () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    validarCupon.and.returnValue(throwError(() => ({ status: 503, error: {} })));
    componente.textoCupon.set('DEMO10');

    componente.aplicarCupon();

    expect(componente.cuponError()).toContain('No se pudo validar');
    expect(componente.cuponVigente()).toBeNull();
    expect(componente.totalFinal()).toBe(19990);
  });

  it('un cupón inexistente (404) avisa que no existe', () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    validarCupon.and.returnValue(throwError(() => ({ status: 404, error: { error: 'no_encontrado', mensaje: 'cupon no existe' } })));
    componente.textoCupon.set('NOEXISTE');

    componente.aplicarCupon();

    expect(componente.cuponError()).toBe('El cupón no existe.');
    expect(componente.cuponVigente()).toBeNull();
  });

  it('un cupón del 100% no envía checkout con monto cero', async () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    validarCupon.and.returnValue(of({ codigo: 'TOTAL100', descuentoPct: 100, valido: true, motivo: null }));
    componente.textoCupon.set('TOTAL100');
    componente.aplicarCupon();

    await componente.finalizarCompra();

    expect(componente.totalFinal()).toBe(0);
    expect(componente.cuponError()).toContain('100%');
    expect(checkout).not.toHaveBeenCalled();
    expect(componente.registrando()).toBeFalse();
  });

  it('retirar el código quita el descuento y limpia el texto', () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    componente.textoCupon.set('DEMO10');
    componente.aplicarCupon();
    expect(componente.descuento()).toBe(2998);

    componente.retirarCupon();

    expect(componente.cuponVigente()).toBeNull();
    expect(componente.textoCupon()).toBe('');
    expect(componente.descuento()).toBe(0);
    expect(componente.totalFinal()).toBe(19990);
  });

  it('al confirmar envía codigoCupon y consume el desglose del backend', async () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    checkout.and.returnValue(of({
      ...checkoutOk, totalClp: 16992, subtotalClp: 19990, descuentoClp: 2998, codigoCupon: 'DEMO10',
    }));
    componente.textoCupon.set('DEMO10');
    componente.aplicarCupon();

    await componente.finalizarCompra();

    expect(checkout).toHaveBeenCalledWith(undefined, jasmine.any(String), 'DEMO10');
    expect(componente.mensaje()).toContain('DEMO10');
    expect(componente.cuponVigente()).toBeNull();
  });

  it('cambiar el cupón tras un resultado incierto genera una Idempotency-Key nueva', async () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    validarCupon.and.returnValues(
      of(cuponValido),
      of({ codigo: 'OTRO20', descuentoPct: 20, valido: true, motivo: null }),
    );
    checkout.and.returnValue(throwError(() => ({ status: 0 })));
    componente.textoCupon.set('DEMO10');
    componente.aplicarCupon();
    await componente.finalizarCompra();
    const primeraClave = checkout.calls.first().args[1];

    componente.retirarCupon();
    componente.textoCupon.set('OTRO20');
    componente.aplicarCupon();
    await componente.finalizarCompra();

    expect(checkout.calls.count()).toBe(2);
    expect(checkout.calls.first().args[2]).toBe('DEMO10');
    expect(checkout.calls.mostRecent().args[2]).toBe('OTRO20');
    expect(checkout.calls.mostRecent().args[1]).not.toBe(primeraClave);
  });

  it('un 400 al confirmar con cupón lo retira y conserva el carrito', async () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    checkout.and.returnValue(throwError(() => ({ status: 400 })));
    componente.textoCupon.set('DEMO10');
    componente.aplicarCupon();

    await componente.finalizarCompra();

    expect(componente.cuponVigente()).toBeNull();
    expect(componente.cuponError()).toContain('ya no es válido');
    expect(componente.error()).toBe('');
    expect(componente.totalFinal()).toBe(19990);
  });

  it('un 400 por total cero muestra el motivo del backend y conserva el cupón', async () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    checkout.and.returnValue(throwError(() => ({
      status: 400,
      error: { message: 'El cupón cubre el 100% del total; se requiere un monto mayor a cero para pagar' },
    })));
    componente.textoCupon.set('DEMO10');
    componente.aplicarCupon();

    await componente.finalizarCompra();

    expect(componente.cuponError()).toContain('100%');
    expect(componente.cuponVigente()).not.toBeNull();
    expect(componente.claveCheckout()).toBeNull();
  });

  it('el cupón validado por otra identidad no descuenta ni se envía al checkout', async () => {
    const componente = configurar(NEVER, [itemConPrecio]) as any;
    componente.textoCupon.set('DEMO10');
    componente.aplicarCupon();
    expect(componente.descuento()).toBe(2998);

    oid.set('u-2');

    expect(componente.descuento()).toBe(0);
    await componente.finalizarCompra();
    expect(checkout).toHaveBeenCalledWith(undefined, jasmine.any(String), undefined);
  });
});
