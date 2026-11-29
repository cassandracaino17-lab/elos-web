"use strict";

/*
 * Elos Web — service worker.
 * Guarda os arquivos do app para uso offline. Os dados do usuário
 * ficam no IndexedDB e nunca passam por aqui.
 * Ao publicar uma nova versão do app, aumente VERSAO.
 */
const VERSAO = "elos-v5";

const ARQUIVOS = [
    "./",
    "./index.html",
    "./style.css",
    "./script.js",
    "./storage.js",
    "./backup.js",
    "./pwa.js",
    "./avisos.js",
    "./manifest.webmanifest",
    "./elos-icon.png",
    "./icon-192.png",
    "./icon-512.png",
    "./icon-maskable-512.png",
    "./apple-touch-icon.png"
];

self.addEventListener("install", function(evento) {
    evento.waitUntil(
        caches.open(VERSAO)
            .then(function(cache) { return cache.addAll(ARQUIVOS); })
            .then(function() { return self.skipWaiting(); })
    );
});

self.addEventListener("activate", function(evento) {
    evento.waitUntil(
        caches.keys()
            .then(function(nomes) {
                return Promise.all(
                    nomes
                        .filter(function(nome) { return nome !== VERSAO; })
                        .map(function(nome) { return caches.delete(nome); })
                );
            })
            .then(function() { return self.clients.claim(); })
    );
});

// Responde do cache e atualiza em segundo plano (a nova versão
// aparece na abertura seguinte).
self.addEventListener("fetch", function(evento) {
    const pedido = evento.request;

    if (pedido.method !== "GET") {
        return;
    }

    const url = new URL(pedido.url);

    if (url.origin !== self.location.origin) {
        return;
    }

    evento.respondWith(
        caches.open(VERSAO).then(function(cache) {
            return cache.match(pedido, { ignoreSearch: true }).then(function(guardado) {
                const rede = fetch(pedido)
                    .then(function(resposta) {
                        if (resposta && resposta.ok) {
                            cache.put(pedido, resposta.clone());
                        }
                        return resposta;
                    })
                    .catch(function() {
                        if (guardado) {
                            return guardado;
                        }
                        if (pedido.mode === "navigate") {
                            return cache.match("./index.html");
                        }
                        return Response.error();
                    });

                return guardado || rede;
            });
        })
    );
});

// ---------- Avisos (notificações com o app fechado) ----------

self.addEventListener("push", function(evento) {
    let titulo = "Elos";
    let texto = "Você tem contatos para fazer hoje.";

    try {
        const dados = evento.data ? evento.data.json() : null;
        if (dados && typeof dados.titulo === "string") { titulo = dados.titulo; }
        if (dados && typeof dados.texto === "string") { texto = dados.texto; }
    } catch {
        // mantém o texto padrão
    }

    // O iPhone exige que todo push mostre uma notificação.
    evento.waitUntil(
        self.registration.showNotification(titulo, {
            body: texto,
            icon: "./icon-192.png",
            badge: "./icon-192.png",
            tag: "elos-aviso"
        })
    );
});

self.addEventListener("notificationclick", function(evento) {
    evento.notification.close();

    evento.waitUntil(
        self.clients.matchAll({ type: "window", includeUncontrolled: true })
            .then(function(janelas) {
                for (const janela of janelas) {
                    if ("focus" in janela) {
                        return janela.focus();
                    }
                }
                return self.clients.openWindow("./index.html");
            })
    );
});
