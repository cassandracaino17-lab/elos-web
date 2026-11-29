// Recebe e guarda: o endereço de entrega das notificações do aparelho
// e uma lista de dias com um texto genérico. Nunca recebe nomes.
import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

const SERVIDORES_PERMITIDOS = [
    /(^|\.)push\.apple\.com$/,
    /(^|\.)googleapis\.com$/,
    /(^|\.)push\.services\.mozilla\.com$/,
    /(^|\.)notify\.windows\.com$/
];

const LIMITE_CORPO = 60000;
const MAXIMO_AVISOS = 120;

function resposta(corpo, status = 200) {
    return new Response(JSON.stringify(corpo), {
        status,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
}

function enderecoValido(endpoint) {
    if (typeof endpoint !== "string" || endpoint.length > 1000) {
        return false;
    }
    try {
        const url = new URL(endpoint);
        return (
            url.protocol === "https:" &&
            SERVIDORES_PERMITIDOS.some(function(padrao) {
                return padrao.test(url.hostname);
            })
        );
    } catch {
        return false;
    }
}

function fusoValido(fuso) {
    if (typeof fuso !== "string" || fuso.length > 64) {
        return false;
    }
    try {
        new Intl.DateTimeFormat("en", { timeZone: fuso });
        return true;
    } catch {
        return false;
    }
}

function dataValida(texto) {
    if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
        return false;
    }
    const d = new Date(`${texto}T12:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

function chaveDoAparelho(endpoint) {
    return createHash("sha256").update(endpoint).digest("hex");
}

export default async function(req) {
    if (req.method !== "POST" && req.method !== "DELETE") {
        return resposta({ erro: "Método não permitido." }, 405);
    }

    let corpo;
    try {
        const texto = await req.text();
        if (texto.length > LIMITE_CORPO) {
            return resposta({ erro: "Pedido grande demais." }, 413);
        }
        corpo = JSON.parse(texto);
    } catch {
        return resposta({ erro: "Pedido inválido." }, 400);
    }

    const assinatura = corpo && corpo.assinatura;
    const endpoint = assinatura && assinatura.endpoint;

    if (!enderecoValido(endpoint)) {
        return resposta({ erro: "Endereço de notificação inválido." }, 400);
    }

    const loja = getStore("avisos");
    const chave = chaveDoAparelho(endpoint);

    if (req.method === "DELETE") {
        await loja.delete(chave);
        return resposta({ ok: true });
    }

    const chaves = assinatura.keys;
    if (
        !chaves || typeof chaves.p256dh !== "string" ||
        typeof chaves.auth !== "string" ||
        chaves.p256dh.length > 200 || chaves.auth.length > 100
    ) {
        return resposta({ erro: "Chaves da assinatura inválidas." }, 400);
    }

    if (!Number.isInteger(corpo.hora) || corpo.hora < 0 || corpo.hora > 23) {
        return resposta({ erro: "Horário inválido." }, 400);
    }

    if (!fusoValido(corpo.fuso)) {
        return resposta({ erro: "Fuso horário inválido." }, 400);
    }

    if (!Array.isArray(corpo.avisos) || corpo.avisos.length > MAXIMO_AVISOS) {
        return resposta({ erro: "Lista de avisos inválida." }, 400);
    }

    const avisos = [];
    for (const aviso of corpo.avisos) {
        if (
            !aviso || !dataValida(aviso.data) ||
            typeof aviso.texto !== "string" ||
            aviso.texto.length < 1 || aviso.texto.length > 140
        ) {
            return resposta({ erro: "Aviso inválido." }, 400);
        }
        avisos.push({ data: aviso.data, texto: aviso.texto });
    }

    const anterior = await loja.get(chave, { type: "json" });

    await loja.setJSON(chave, {
        assinatura: {
            endpoint,
            keys: { p256dh: chaves.p256dh, auth: chaves.auth }
        },
        hora: corpo.hora,
        fuso: corpo.fuso,
        avisos,
        ultimoEnvio: anterior && anterior.ultimoEnvio ? anterior.ultimoEnvio : "",
        atualizadoEm: new Date().toISOString()
    });

    return resposta({ ok: true, avisos: avisos.length });
}

export const config = { path: "/api/registrar" };
