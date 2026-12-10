"""Capturas del botón Agregar al carrito con respuestas HTTP controladas.

Uso: python docs/evidencias/capturar-agregar-carrito.py
Requiere el frontend levantado en http://localhost:4200 (ng serve).
No usa tokens reales ni datos de tarjeta: la sesión y las respuestas son falsas.
"""

import base64
import json
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "http://localhost:4200"
OUT = "docs/evidencias"

PRODUCTOS = [
    {
        "id": "vinilo-1",
        "nombre": "Nocturno",
        "artistaOMarca": "Ana Volant",
        "categoria": "vinilo",
        "precioClp": 19990,
        "stock": 4,
        "descripcion": "Vinilo de prueba para la evidencia.",
    },
    {
        "id": "vinilo-2",
        "nombre": "Ámbar",
        "artistaOMarca": "Los Tres",
        "categoria": "vinilo",
        "precioClp": 17990,
        "stock": 3,
    },
]


def token_de_prueba():
    def b64(obj):
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip("=")

    header = b64({"alg": "none", "typ": "JWT"})
    payload = b64(
        {
            "sub": "eft-demo",
            "email": "demo@pedidos360.cl",
            "exp": int(time.time()) + 3600,
        }
    )
    return f"{header}.{payload}.firma-de-prueba"


def esperar_servidor():
    for _ in range(60):
        try:
            with urllib.request.urlopen(BASE, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(1)
    raise RuntimeError("ng serve no respondió en " + BASE)


def responder_productos(route):
    route.fulfill(status=200, content_type="application/json", body=json.dumps(PRODUCTOS))


def responder_ok(route):
    route.fulfill(
        status=201,
        content_type="application/json",
        body=json.dumps(
            {
                "id": "item-1",
                "carritoId": "carrito-demo",
                "productoId": "vinilo-1",
                "cantidad": 1,
                "precioUnitarioClp": 19990,
            }
        ),
    )


def responder_error(route):
    route.fulfill(
        status=500,
        content_type="application/json",
        body=json.dumps({"message": "fallo controlado"}),
    )


def nueva_pagina(browser, ancho, alto, handler_items):
    context = browser.new_context(viewport={"width": ancho, "height": alto})
    context.add_init_script(
        "sessionStorage.setItem('p360-cognito-id', '" + token_de_prueba() + "');"
    )
    page = context.new_page()
    page.route("**/productos*", responder_productos)
    page.route("**/carrito/items", handler_items)
    page.goto(BASE, wait_until="networkidle")
    page.locator("app-boton-agregar button").first.wait_for()
    return context, page


def capturar(browser, ancho, alto, sufijo, modo):
    estado = {"handler": responder_error if modo in ("error", "reintento") else responder_ok}
    context, page = nueva_pagina(
        browser, ancho, alto, lambda route: estado["handler"](route)
    )
    boton = page.locator("app-boton-agregar button").first
    boton.click()

    try:
        if modo == "exito":
            page.locator('[role="status"]').wait_for(timeout=10000)
        else:
            page.locator('[role="alert"]').wait_for(timeout=10000)
            if modo == "reintento":
                estado["handler"] = responder_ok
                page.get_by_role("button", name="Reintentar").click()
                page.locator('[role="status"]').wait_for(timeout=10000)
    except Exception:
        print("DEBUG texto:", page.locator("body").inner_text()[:1200])
        page.screenshot(path=f"{OUT}/debug-{modo}-{sufijo}.png", full_page=True)
        raise

    page.screenshot(path=f"{OUT}/agregar-carrito-{modo}-{sufijo}.png", full_page=True)
    context.close()
    print(f"captura: agregar-carrito-{modo}-{sufijo}.png")


def main():
    esperar_servidor()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for ancho, alto, sufijo in [(1280, 800, "escritorio"), (390, 844, "movil")]:
            for modo in ["exito", "error", "reintento"]:
                capturar(browser, ancho, alto, sufijo, modo)
        browser.close()


if __name__ == "__main__":
    main()
