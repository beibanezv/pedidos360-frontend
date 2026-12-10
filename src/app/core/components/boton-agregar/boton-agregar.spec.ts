import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { Producto } from '../../models/producto';
import { AuthService } from '../../security/auth.service';
import { CognitoAuthService } from '../../security/cognito-auth.service';
import { BotonAgregar } from './boton-agregar';

describe('BotonAgregar', () => {
  const producto = new Producto({
    id: 'prod-1',
    nombre: 'Nocturno',
    artistaOMarca: 'Ana Volant',
    categoria: 'vinilo',
    precioClp: 19990,
    stock: 4,
  });
  const url = 'http://localhost:8082/carrito/items';

  let http: HttpTestingController;
  let navigate: jasmine.Spy;

  function configurar(conSesion = true) {
    const sesion = signal(conSesion);
    TestBed.configureTestingModule({
      imports: [BotonAgregar],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { logueado: () => false } },
        { provide: CognitoAuthService, useValue: { logueadoCognito: sesion } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));

    const fixture = TestBed.createComponent(BotonAgregar);
    fixture.componentRef.setInput('producto', producto);
    fixture.detectChanges();
    return fixture;
  }

  function boton(fixture: ReturnType<typeof configurar>): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  afterEach(() => http.verify());

  it('confirma solo después del éxito de la API y avisa al padre', () => {
    const fixture = configurar();
    const emitido = jasmine.createSpy('agregado');
    fixture.componentInstance.agregado.subscribe(emitido);

    boton(fixture).click();
    const peticion = http.expectOne(url);
    expect(peticion.request.method).toBe('POST');
    peticion.flush({ id: 'item-1' });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Agregado al carrito.');
    expect(emitido).toHaveBeenCalledWith(producto);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('muestra el error en pantalla con opción de reintentar', () => {
    const fixture = configurar();
    boton(fixture).click();
    http.expectOne(url).flush('falló', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'No se pudo agregar el producto',
    );
    const reintentar = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Reintentar'));
    expect(reintentar).toBeTruthy();
  });

  it('reintenta con una segunda petición y confirma si ésta funciona', () => {
    const fixture = configurar();
    boton(fixture).click();
    http.expectOne(url).flush('falló', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    const reintentar = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Reintentar'));
    reintentar!.click();
    http.expectOne(url).flush({ id: 'item-2' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Agregado al carrito.');
  });

  it('un doble clic envía una sola petición mientras la primera está en curso', () => {
    const fixture = configurar();
    const botonAgregar = boton(fixture);
    botonAgregar.click();
    botonAgregar.click();

    const peticiones = http.match(url);
    expect(peticiones.length).toBe(1);
    peticiones[0].flush({ id: 'item-3' });
    fixture.detectChanges();
  });

  it('sin sesión conserva el POST de invitado y redirige al login', () => {
    const fixture = configurar(false);
    boton(fixture).click();
    http.expectOne(url).flush('sin token', { status: 401, statusText: 'Unauthorized' });

    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});
