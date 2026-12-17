import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { Admin } from './admin';
import { Producto, ProductoBackend } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';
import { CuponService } from '../services/cupon.service';

const crudo = (stock: number): ProductoBackend => ({
  id: 'p1', nombre: 'Costera EP', artistaOMarca: 'Los Bunkers', categoria: 'vinilo',
  precioClp: 15990, stock, descripcion: 'Vinilo edición limitada',
});

function montar(
  getProductos: jasmine.Spy,
  actualizar: jasmine.Spy,
  crear = jasmine.createSpy().and.returnValue(of(null)),
  crearCupon = jasmine.createSpy().and.returnValue(of({
    codigo: 'DEMO10', descuentoPct: 10, usosMaximos: 100, expiraEn: '2099-01-01T00:00:00.000Z',
  })),
) {
  TestBed.configureTestingModule({
    imports: [Admin],
    providers: [
      { provide: ProductoService, useValue: {
        getProductos, actualizar, crear, eliminar: () => of(null),
      } },
      { provide: CuponService, useValue: { crear: crearCupon } },
    ],
  });
  const fixture = TestBed.createComponent(Admin);
  fixture.detectChanges();
  return fixture;
}

describe('Admin — edición de stock', () => {
  it('guarda el stock releyendo y enviando el producto fresco completo', () => {
    const fresco = new Producto(crudo(3));
    const getProductos = jasmine.createSpy().and.callFake(() => of([new Producto(crudo(3))]));
    const actualizar = jasmine.createSpy().and.returnValue(of(crudo(9)));
    const fixture = montar(getProductos, actualizar);

    fixture.componentInstance.guardarStock(fresco, '9');
    fixture.detectChanges();

    expect(actualizar).toHaveBeenCalledOnceWith('p1', jasmine.objectContaining({
      nombre: 'Costera EP', artistaOMarca: 'Los Bunkers', categoria: 'vinilo',
      precioClp: 15990, stock: 9, descripcion: 'Vinilo edición limitada',
    }));
    expect(fixture.nativeElement.textContent).toContain('Stock actualizado.');
    // carga inicial + relectura previa al PUT + recarga tras guardar
    expect(getProductos).toHaveBeenCalledTimes(3);
  });

  it('no sobrescribe si el stock cambió entre la fila y la relectura', () => {
    const filaVieja = new Producto(crudo(3));
    const getProductos = jasmine.createSpy().and.returnValue(of([new Producto(crudo(7))]));
    const actualizar = jasmine.createSpy();
    const fixture = montar(getProductos, actualizar);

    fixture.componentInstance.guardarStock(filaVieja, '9');
    fixture.detectChanges();

    expect(actualizar).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('cambió');
    expect(fixture.nativeElement.textContent).toContain('ahora 7');
  });

  it('rechaza stock negativo o no entero sin llamar al backend', () => {
    const producto = new Producto(crudo(3));
    const getProductos = jasmine.createSpy().and.returnValue(of([producto]));
    const actualizar = jasmine.createSpy();
    const fixture = montar(getProductos, actualizar);

    for (const valor of ['-1', '2.5', '', 'abc', '2147483648']) {
      fixture.componentInstance.guardarStock(producto, valor);
    }
    fixture.detectChanges();

    expect(actualizar).not.toHaveBeenCalled();
    expect(getProductos).toHaveBeenCalledTimes(1); // solo la carga inicial
    expect(fixture.nativeElement.textContent).toContain('entero');
  });

  it('bloquea un segundo envío mientras el primero sigue en curso', () => {
    const producto = new Producto(crudo(3));
    const pendiente = new Subject<ProductoBackend>();
    const getProductos = jasmine.createSpy().and.returnValue(of([new Producto(crudo(3))]));
    const actualizar = jasmine.createSpy().and.returnValue(pendiente);
    const fixture = montar(getProductos, actualizar);

    fixture.componentInstance.guardarStock(producto, '9');
    fixture.componentInstance.guardarStock(producto, '9');

    expect(actualizar).toHaveBeenCalledTimes(1);
    pendiente.next(crudo(9));
    pendiente.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Stock actualizado.');
  });

  it('muestra el error si el backend rechaza la actualización', () => {
    const producto = new Producto(crudo(3));
    const getProductos = jasmine.createSpy().and.returnValue(of([new Producto(crudo(3))]));
    const fallo = new Subject<ProductoBackend>();
    const actualizar = jasmine.createSpy().and.returnValue(fallo);
    const fixture = montar(getProductos, actualizar);

    fixture.componentInstance.guardarStock(producto, '9');
    fallo.error({ status: 403 });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('403');
  });
});


describe('Admin — creación de productos', () => {
  it('rechaza precios fraccionarios y stocks fuera del rango del backend', () => {
    const crear = jasmine.createSpy();
    const fixture = montar(jasmine.createSpy().and.returnValue(of([])), jasmine.createSpy(), crear);
    const form = fixture.nativeElement.querySelector('form');

    for (const [precio, stock] of [['1e3', '2'], ['9.5', '2'], ['1000', '2147483648']]) {
      fixture.componentInstance.crear(form, 'Disco', 'Artista', 'vinilo', precio, stock, '');
    }

    expect(crear).not.toHaveBeenCalled();
  });

  it('evita altas duplicadas y limpia el formulario al confirmar el alta', () => {
    const respuesta = new Subject<ProductoBackend>();
    const crear = jasmine.createSpy().and.returnValue(respuesta);
    const fixture = montar(jasmine.createSpy().and.returnValue(of([])), jasmine.createSpy(), crear);
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    const nombre = form.elements.namedItem('nombre') as HTMLInputElement;
    nombre.value = 'Disco';

    fixture.componentInstance.crear(form, nombre.value, 'Artista', 'vinilo', '1000', '0', '');
    fixture.componentInstance.crear(form, nombre.value, 'Artista', 'vinilo', '1000', '0', '');
    fixture.detectChanges();

    expect(crear).toHaveBeenCalledTimes(1);
    expect(form.querySelector('fieldset')?.disabled).toBeTrue();
    expect(nombre.value).toBe('Disco');

    respuesta.next(crudo(0));
    respuesta.complete();
    fixture.detectChanges();
    expect(form.querySelector('fieldset')?.disabled).toBeFalse();
    expect(nombre.value).toBe('');
  });
});

describe('Admin — creación de cupones', () => {
  const futuro = '2099-01-01T00:00';

  it('envía codigo recortado, descuentoPct, usosMaximos y expiraEn en ISO', () => {
    const crearCupon = jasmine.createSpy().and.returnValue(of({
      codigo: 'DEMO10', descuentoPct: 10, usosMaximos: 100, expiraEn: '2099-01-01T00:00:00.000Z',
    }));
    const fixture = montar(jasmine.createSpy().and.returnValue(of([])), jasmine.createSpy(), undefined, crearCupon);
    const form: HTMLFormElement = fixture.nativeElement.querySelectorAll('form')[1];

    fixture.componentInstance.crearCupon(form, ' DEMO10 ', '10', '100', futuro);
    fixture.detectChanges();

    expect(crearCupon).toHaveBeenCalledOnceWith({
      codigo: 'DEMO10',
      descuentoPct: 10,
      usosMaximos: 100,
      expiraEn: new Date(futuro).toISOString(),
    });
    expect(fixture.nativeElement.textContent).toContain('Cupón DEMO10 creado.');
  });

  it('rechaza código vacío y valores fuera del rango del backend sin llamar al servicio', () => {
    const crearCupon = jasmine.createSpy();
    const fixture = montar(jasmine.createSpy().and.returnValue(of([])), jasmine.createSpy(), undefined, crearCupon);
    const form: HTMLFormElement = fixture.nativeElement.querySelectorAll('form')[1];

    for (const [codigo, pct, usos, expira] of [
      ['', '10', '100', futuro],
      ['X', '0', '100', futuro],
      ['X', '101', '100', futuro],
      ['X', '2.5', '100', futuro],
      ['X', '10', '0', futuro],
      ['X', '10', '1.5', futuro],
      ['X', '10', '100', ''],
      ['X', '10', '100', '2000-01-01T00:00'],
    ] as const) {
      fixture.componentInstance.crearCupon(form, codigo, pct, usos, expira);
    }

    expect(crearCupon).not.toHaveBeenCalled();
  });

  it('bloquea un segundo envío en curso y muestra el 409 de código duplicado', () => {
    const respuesta = new Subject<unknown>();
    const crearCupon = jasmine.createSpy().and.returnValue(respuesta);
    const fixture = montar(jasmine.createSpy().and.returnValue(of([])), jasmine.createSpy(), undefined, crearCupon);
    const form: HTMLFormElement = fixture.nativeElement.querySelectorAll('form')[1];

    fixture.componentInstance.crearCupon(form, 'DEMO10', '10', '5', futuro);
    fixture.componentInstance.crearCupon(form, 'DEMO10', '10', '5', futuro);
    expect(crearCupon).toHaveBeenCalledTimes(1);

    respuesta.error({ status: 409 });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Ya existe un cupón');
  });
});
