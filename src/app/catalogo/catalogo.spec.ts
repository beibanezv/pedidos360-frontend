import { signal } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Catalogo } from './catalogo';
import { AuthService } from '../core/security/auth.service';
import { CognitoAuthService } from '../core/security/cognito-auth.service';
import { Producto } from '../core/models/producto';
import { CarritoService } from '../services/carrito.service';
import { ExperienciaService } from '../services/experiencia.service';
import { ProductoService } from '../services/producto.service';

describe('Catalogo (recomendaciones)', () => {
  const ficha = new Producto({
    id: 'tornamesa', nombre: 'Tornamesa A', artistaOMarca: 'Ensayo',
    categoria: 'tornamesa', precioClp: 18990, stock: 4,
  });
  const alternativa = new Producto({ ...ficha.raw, id: 'otra', nombre: 'Tornamesa B' });
  const vinilo = new Producto({ ...ficha.raw, id: 'vinilo', nombre: 'Vinilo A', categoria: 'vinilo' });

  function configurar(conSesion = true) {
    const sesion = signal(conSesion);
    const recomendaciones = jasmine.createSpy('recomendaciones')
      .and.returnValues(of([vinilo]), of([vinilo]), of([alternativa]), of([alternativa]), of([alternativa]));
    TestBed.configureTestingModule({
      imports: [Catalogo],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { logueado: () => false } },
        { provide: CognitoAuthService, useValue: { logueadoCognito: sesion } },
        { provide: CarritoService, useValue: {} },
        { provide: ProductoService, useValue: { getProductos: () => of([ficha]), getDetalle: () => of(ficha) } },
        { provide: ExperienciaService, useValue: { recomendaciones } },
      ],
    });
    const fixture = TestBed.createComponent(Catalogo);
    fixture.detectChanges();
    return { fixture, recomendaciones, sesion };
  }

  it('refresca al abrir una ficha aunque la primera lectura aún sea anterior a Kafka', fakeAsync(() => {
    const { fixture, recomendaciones } = configurar();
    const sugerencias: HTMLElement = fixture.nativeElement.querySelector('.recomendaciones');
    expect(sugerencias.textContent).toContain(vinilo.titulo);

    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    fixture.componentInstance.abrirDetalle(ficha, dialogo);
    dialogo.close();
    fixture.detectChanges();
    tick(500);
    fixture.detectChanges();
    expect(sugerencias.textContent).toContain(vinilo.titulo);

    tick(5000);
    fixture.detectChanges();
    expect(sugerencias.textContent).toContain(alternativa.titulo);
    expect(recomendaciones).toHaveBeenCalledTimes(5);
    fixture.destroy();
  }));

  it('cancela el refresco pendiente cuando termina la sesión', fakeAsync(() => {
    const { fixture, recomendaciones, sesion } = configurar();
    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    fixture.componentInstance.abrirDetalle(ficha, dialogo);
    dialogo.close();
    fixture.detectChanges();
    sesion.set(false);
    fixture.detectChanges();

    tick(6000);
    expect(fixture.nativeElement.querySelector('.recomendaciones')).toBeNull();
    expect(recomendaciones).toHaveBeenCalledTimes(1);
    fixture.destroy();
  }));
});
