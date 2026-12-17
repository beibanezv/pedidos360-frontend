import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { CuponService } from './cupon.service';
import { descuentoEstimadoClp } from '../core/models/cupon';

describe('CuponService', () => {
  let service: CuponService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(CuponService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('validar hace GET a ms-cupones :8088 con el código recortado y codificado', () => {
    let respuesta: unknown;
    service.validar(' DEMO 10 ').subscribe((res) => (respuesta = res));

    const req = http.expectOne('http://localhost:8088/cupones/DEMO%2010/validar');
    expect(req.request.method).toBe('GET');
    req.flush({ codigo: 'DEMO 10', descuentoPct: 10, valido: true, motivo: null });
    expect(respuesta).toEqual({ codigo: 'DEMO 10', descuentoPct: 10, valido: true, motivo: null });
  });

  it('crear hace POST a ms-cupones :8088 con codigo, descuentoPct, usosMaximos y expiraEn', () => {
    const datos = { codigo: 'DEMO10', descuentoPct: 10, usosMaximos: 100, expiraEn: '2099-01-01T00:00:00.000Z' };
    service.crear(datos).subscribe();

    const req = http.expectOne('http://localhost:8088/cupones');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(datos);
    req.flush(datos);
  });
});

describe('descuentoEstimadoClp', () => {
  it('aplica floor(subtotal * pct / 100)', () => {
    expect(descuentoEstimadoClp(19990, 15)).toBe(2998); // 2998,5 -> 2998
    expect(descuentoEstimadoClp(9999, 10)).toBe(999); // 999,9 -> 999
    expect(descuentoEstimadoClp(18990, 0)).toBe(0);
  });
});
