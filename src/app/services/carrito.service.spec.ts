import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CarritoService } from './carrito.service';
import { Producto } from '../core/models/producto';
import type { CarritoDTO } from '../core/models/carrito';

const producto = new Producto({
  id: 'prod-1',
  nombre: 'Nocturno',
  artistaOMarca: 'Ana Volant',
  categoria: 'vinilo',
  precioClp: 19990,
  stock: 4,
});

describe('CarritoService', () => {
  let service: CarritoService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CarritoService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('carga las dos unidades existentes al entrar y suma la tercera sin abrir el carrito', () => {
    service.reiniciarContador();
    service.obtenerCarrito().subscribe();
    http.expectOne('http://localhost:8082/carrito').flush({ items: [{ cantidad: 2 }] });
    expect(service.count()).toBe(2);
    service.agregarItem(producto).subscribe();
    http.expectOne('http://localhost:8082/carrito/items').flush({ id: 'nueva' });
    expect(service.count()).toBe(3);
    service.reiniciarContador();
    expect(service.count()).toBe(0);
  });

  it('ignora la lectura de una sesión anterior al cerrar sesión', () => {
    service.obtenerCarrito().subscribe();
    service.reiniciarContador();
    http.expectOne('http://localhost:8082/carrito').flush({ items: [{ cantidad: 4 }] });
    expect(service.count()).toBe(0);
  });

  it('agregarItem envía productoId + cantidad + precioUnitarioClp', () => {
    service.agregarItem(producto, 2).subscribe();

    const req = http.expectOne('http://localhost:8082/carrito/items');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      productoId: 'prod-1',
      cantidad: 2,
      precioUnitarioClp: 19990,
    });
    req.flush({ id: 'item-1' });
  });

  it('obtenerCarrito actualiza el badge con la suma de cantidades', () => {    const carrito: CarritoDTO = {
      id: 'c-1',
      usuarioId: 'u-1',
      createdAt: '2026-09-04T00:00:00Z',
      items: [
        { id: 'i-1', carritoId: 'c-1', productoId: 'p-1', cantidad: 2, precioUnitarioClp: 100 },
        { id: 'i-2', carritoId: 'c-1', productoId: 'p-2', cantidad: 3, precioUnitarioClp: 200 },
      ],
    };

    service.obtenerCarrito().subscribe();
    http.expectOne('http://localhost:8082/carrito').flush(carrito);

    expect(service.count()).toBe(5);
  });

  it('checkout con email lo manda como query param', () => {
    service.checkout('a@b.cl').subscribe();

    const req = http.expectOne('http://localhost:8082/carrito/checkout?email=a@b.cl');
    expect(req.request.method).toBe('POST');
    req.flush({ carritoId: 'c-1', usuarioId: 'u-1', itemsComprados: 1, totalClp: 100, estado: 'checkout_ok' });
  });

  it('checkout sin email no manda params', () => {
    service.checkout().subscribe();

    const req = http.expectOne('http://localhost:8082/carrito/checkout');
    expect(req.request.method).toBe('POST');
    req.flush({ carritoId: 'c-1', usuarioId: 'u-1', itemsComprados: 1, totalClp: 100, estado: 'checkout_ok' });
  });

  it('checkout envía codigoCupon como query param junto al email y la Idempotency-Key', () => {
    service.checkout('a@b.cl', 'clave-1', 'DEMO10').subscribe();

    const req = http.expectOne('http://localhost:8082/carrito/checkout?email=a@b.cl&codigoCupon=DEMO10');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Idempotency-Key')).toBe('clave-1');
    req.flush({
      carritoId: 'c-1', usuarioId: 'u-1', itemsComprados: 1, totalClp: 16992, estado: 'checkout_ok',
      subtotalClp: 19990, descuentoClp: 2998, codigoCupon: 'DEMO10',
    });
  });

  it('checkout con cupón y sin email solo manda codigoCupon', () => {
    service.checkout(undefined, undefined, 'DEMO10').subscribe();

    const req = http.expectOne('http://localhost:8082/carrito/checkout?codigoCupon=DEMO10');
    expect(req.request.method).toBe('POST');
    req.flush({ carritoId: 'c-1', usuarioId: 'u-1', itemsComprados: 1, totalClp: 100, estado: 'checkout_ok' });
  });

  it('checkout envía Idempotency-Key cuando se reintenta la misma operación', () => {
    const clave = 'clave-estable-123';
    service.checkout('a@b.cl', clave).subscribe();

    const req = http.expectOne('http://localhost:8082/carrito/checkout?email=a@b.cl');
    expect(req.request.headers.get('Idempotency-Key')).toBe(clave);
    req.flush({ carritoId: 'c-1', usuarioId: 'u-1', itemsComprados: 1, totalClp: 100, estado: 'checkout_ok' });
  });
});
