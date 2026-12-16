import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { Admin } from './admin';
import { Producto, ProductoBackend } from '../core/models/producto';
import { ProductoService } from '../services/producto.service';

const crudo = (stock: number): ProductoBackend => ({
  id: 'p1', nombre: 'Costera EP', artistaOMarca: 'Los Bunkers', categoria: 'vinilo',
  precioClp: 15990, stock, descripcion: 'Vinilo edición limitada',
});

function montar(getProductos: jasmine.Spy, actualizar: jasmine.Spy) {
  TestBed.configureTestingModule({
    imports: [Admin],
    providers: [{ provide: ProductoService, useValue: {
      getProductos, actualizar, crear: () => of(null), eliminar: () => of(null),
    } }],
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

    for (const valor of ['-1', '2.5', '', 'abc']) {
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
