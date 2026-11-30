"use strict";

if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", function() {
        navigator.serviceWorker.register("sw.js").catch(function(erro) {
            console.warn("Elos: não foi possível ativar o modo offline.", erro);
        });
    });
}
