// Roda a cada hora. Para cada aparelho, se já passou do horário escolhido
// e há aviso para o dia de hoje, envia a notificação genérica.
import { getStore } from "@netlify/blobs";
import webpush from "web-push";

function dataEHoraLocais(fuso, agora) {
    const partes = new Intl.DateTimeFormat("en-CA", {
        timeZone: fuso,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        hourCycle: "h23"
    }).formatToParts(agora);

    const valor = function(tipo) {
        return partes.find(function(p) { return p.type === tipo; }).value;
    };

    return {
        data: `${valor("year")}-${valor("month")}-${valor("day")}`,
        hora: Number(valor("hour"))
    };
}

export default async function() {
    const publica = process.env.VAPID_PUBLIC_KEY;
    const privada = process.env.VAPID_PRIVATE_KEY;
    const contato = process.env.VAPID_SUBJECT;

    if (!publica || !privada || !contato) {
        console.error("Faltam variáveis VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY ou VAPID_SUBJECT.");
        return;
    }

    webpush.setVapidDetails(contato, publica, privada);

    const loja = getStore("avisos");
    const { blobs } = await loja.list();
    const agora = new Date();
    let enviados = 0;

    for (const { key } of blobs) {
        const registro = await loja.get(key, { type: "json" });

        if (!registro) {
            continue;
        }

        const local = dataEHoraLocais(registro.fuso, agora);
        const restantes = registro.avisos.filter(function(a) {
            return a.data >= local.data;
        });
        const aviso = restantes.find(function(a) { return a.data === local.data; });

        let alterado = restantes.length !== registro.avisos.length;
        registro.avisos = restantes;

        if (
            aviso &&
            local.hora >= registro.hora &&
            registro.ultimoEnvio !== local.data
        ) {
            try {
                await webpush.sendNotification(
                    registro.assinatura,
                    JSON.stringify({ titulo: "Elos", texto: aviso.texto }),
                    { TTL: 6 * 3600, urgency: "normal" }
                );
                registro.ultimoEnvio = local.data;
                alterado = true;
                enviados++;
            } catch (erro) {
                if (erro.statusCode === 404 || erro.statusCode === 410) {
                    await loja.delete(key);
                    continue;
                }
                console.error("Falha ao enviar aviso:", erro.statusCode || erro.message);
            }
        }

        if (alterado) {
            await loja.setJSON(key, registro);
        }
    }

    console.log(`Avisos enviados nesta rodada: ${enviados}`);
}

export const config = { schedule: "0 * * * *" };
