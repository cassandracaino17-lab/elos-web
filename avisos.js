"use strict";

/*
 * Avisos de contatos com o app fechado (notificações push).
 * O servidor recebe apenas: o endereço de entrega do aparelho, o horário
 * escolhido e uma lista de dias com um texto genérico. Nomes, relações e
 * observações nunca saem do aparelho.
 */
(function() {
    const CHAVE_PUBLICA = "BIyiW8uriJSBICG0IYXbm--hNNkiBNn7FHDgUGe0r5AiUFlLKCQ2H0KzzYp2XhqbqtqqcTyzHCHZLqlnIp3BlPA";
    const ENDERECO_API = "/api/registrar";
    const CHAVE_HORA = "elos-hora-aviso";
    const HORA_PADRAO = 9;
    const DIAS_A_FRENTE = 45;
    const INTERVALO_ATRASO = 3;

    const painel = document.getElementById("avisos-celular");
    const botao = document.getElementById("alternar-avisos");
    const seletorHora = document.getElementById("hora-aviso");
    const estado = document.getElementById("estado-avisos");

    // ---------- Datas (sempre no calendário local do aparelho) ----------

    function paraTexto(data) {
        const p = function(n) { return String(n).padStart(2, "0"); };
        return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}`;
    }

    function somarDias(texto, dias) {
        const [a, m, d] = texto.split("-").map(Number);
        return paraTexto(new Date(a, m - 1, d + dias));
    }

    function diferencaEmDias(maior, menor) {
        const [a1, m1, d1] = maior.split("-").map(Number);
        const [a2, m2, d2] = menor.split("-").map(Number);
        return Math.round((Date.UTC(a1, m1 - 1, d1) - Date.UTC(a2, m2 - 1, d2)) / 86400000);
    }

    function mesEDia(texto) {
        return texto.slice(5);
    }

    function bissexto(ano) {
        return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
    }

    function ehAniversarioNoDia(dataBase, dia) {
        if (!dataBase) { return false; }
        if (mesEDia(dataBase) === mesEDia(dia)) { return true; }
        // quem nasceu em 29/02 comemora em 28/02 nos anos não bissextos
        return mesEDia(dataBase) === "02-29" &&
            mesEDia(dia) === "02-28" &&
            !bissexto(Number(dia.slice(0, 4)));
    }

    // ---------- Lista de avisos ----------

    function plural(n, singular, pluralTexto) {
        return `${n} ${n === 1 ? singular : pluralTexto}`;
    }

    function montarTexto(contatos, especiais) {
        const partes = [];
        if (contatos > 0) { partes.push(plural(contatos, "contato para fazer", "contatos para fazer")); }
        if (especiais > 0) { partes.push(plural(especiais, "data especial", "datas especiais")); }
        return `Você tem ${partes.join(" e ")} hoje.`;
    }

    async function calcularAvisos() {
        const vinculos = await window.elosBanco.carregar();
        const hoje = paraTexto(new Date());
        const proximos = [];

        vinculos.forEach(function(v) {
            const datas = (v.interacoes || [])
                .map(function(i) { return i.data; })
                .filter(function(d) { return d <= hoje; })
                .sort();

            if (datas.length > 0) {
                proximos.push(somarDias(datas[datas.length - 1], v.frequencia));
            }
        });

        const avisos = [];

        for (let i = 0; i < DIAS_A_FRENTE; i++) {
            const dia = somarDias(hoje, i);
            let contatos = 0;
            let especiais = 0;

            proximos.forEach(function(proxima) {
                const atraso = diferencaEmDias(dia, proxima);
                if (atraso === 0 || (atraso > 0 && atraso % INTERVALO_ATRASO === 0)) {
                    contatos++;
                }
            });

            vinculos.forEach(function(v) {
                if (ehAniversarioNoDia(v.aniversario, dia)) { especiais++; }
                (v.eventos || []).forEach(function(e) {
                    if (
                        e.data === dia ||
                        (e.recorrencia === "anual" && mesEDia(e.data) === mesEDia(dia))
                    ) {
                        especiais++;
                    }
                });
            });

            if (contatos > 0 || especiais > 0) {
                avisos.push({ data: dia, texto: montarTexto(contatos, especiais) });
            }
        }

        return avisos;
    }

    // ---------- Navegador e servidor ----------

    function chaveParaBytes(texto) {
        const base64 = texto.replace(/-/g, "+").replace(/_/g, "/");
        const preenchido = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
        const binario = atob(preenchido);
        const bytes = new Uint8Array(binario.length);
        for (let i = 0; i < binario.length; i++) { bytes[i] = binario.charCodeAt(i); }
        return bytes;
    }

    function ehApple() {
        return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
            (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    }

    function instalado() {
        return window.matchMedia("(display-mode: standalone)").matches ||
            navigator.standalone === true;
    }

    function suportado() {
        return "serviceWorker" in navigator && "PushManager" in window &&
            "Notification" in window && window.isSecureContext;
    }

    function horaEscolhida() {
        try {
            const h = Number(localStorage.getItem(CHAVE_HORA));
            if (Number.isInteger(h) && h >= 0 && h <= 23 && localStorage.getItem(CHAVE_HORA) !== null) {
                return h;
            }
        } catch {
            // sem armazenamento: usa o padrão
        }
        return HORA_PADRAO;
    }

    function formatarHora(h) {
        return `${String(h).padStart(2, "0")}:00`;
    }

    async function obterAssinatura() {
        const registro = await navigator.serviceWorker.ready;
        return registro.pushManager.getSubscription();
    }

    async function enviarAoServidor(metodo, corpo) {
        const resposta = await fetch(ENDERECO_API, {
            method: metodo,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo)
        });

        if (!resposta.ok) {
            let detalhe = "";
            try { detalhe = (await resposta.json()).erro || ""; } catch { /* sem detalhe */ }
            throw new Error(detalhe || `O servidor respondeu ${resposta.status}.`);
        }
    }

    async function sincronizar() {
        const assinatura = await obterAssinatura();

        if (!assinatura) { return; }

        await enviarAoServidor("POST", {
            assinatura: assinatura.toJSON(),
            hora: horaEscolhida(),
            fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo",
            avisos: await calcularAvisos()
        });
    }

    // ---------- Tela ----------

    function mostrar(texto) {
        estado.textContent = texto;
    }

    async function atualizarTela() {
        if (!suportado()) {
            if (ehApple() && !instalado()) {
                painel.hidden = false;
                botao.hidden = true;
                seletorHora.hidden = true;
                document.getElementById("rotulo-hora-aviso").hidden = true;
                mostrar(
                    "Para receber avisos no iPhone, instale o Elos na tela inicial " +
                    "(Compartilhar → Adicionar à Tela de Início) e abra por lá."
                );
            }
            return;
        }

        painel.hidden = false;
        botao.hidden = false;
        seletorHora.hidden = false;
        document.getElementById("rotulo-hora-aviso").hidden = false;

        if (Notification.permission === "denied") {
            botao.disabled = true;
            mostrar(
                "As notificações do Elos estão bloqueadas neste aparelho. " +
                "Libere em Ajustes → Notificações → Elos e tente de novo."
            );
            return;
        }

        const assinatura = await obterAssinatura();

        if (assinatura) {
            botao.textContent = "Desativar avisos";
            mostrar(`Avisos ativos: você será avisada às ${formatarHora(horaEscolhida())}.`);
        } else {
            botao.textContent = "Ativar avisos neste aparelho";
            mostrar("Avisos desligados. O app só mostra os lembretes quando você o abre.");
        }
    }

    async function ativar() {
        // O pedido de permissão precisa vir direto do toque do usuário.
        const permissao = await Notification.requestPermission();

        if (permissao !== "granted") {
            mostrar("Sem permissão, não dá para enviar avisos.");
            await atualizarTela();
            return;
        }

        const registro = await navigator.serviceWorker.ready;
        const assinatura = await registro.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: chaveParaBytes(CHAVE_PUBLICA)
        });

        try {
            await enviarAoServidor("POST", {
                assinatura: assinatura.toJSON(),
                hora: horaEscolhida(),
                fuso: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo",
                avisos: await calcularAvisos()
            });
        } catch (erro) {
            await assinatura.unsubscribe();
            throw erro;
        }
    }

    async function desativar() {
        const assinatura = await obterAssinatura();

        if (!assinatura) { return; }

        const dados = assinatura.toJSON();
        await assinatura.unsubscribe();

        try {
            await enviarAoServidor("DELETE", { assinatura: { endpoint: dados.endpoint } });
        } catch {
            // O aparelho já parou de receber; o servidor limpa o registro sozinho.
        }
    }

    botao.addEventListener("click", async function() {
        botao.disabled = true;

        try {
            const assinatura = await obterAssinatura();

            if (assinatura) {
                await desativar();
            } else {
                await ativar();
            }
        } catch (erro) {
            mostrar("Não foi possível concluir: " + erro.message);
            botao.disabled = false;
            return;
        }

        botao.disabled = false;
        await atualizarTela();
    });

    for (let h = 0; h <= 23; h++) {
        const opcao = document.createElement("option");
        opcao.value = String(h);
        opcao.textContent = formatarHora(h);
        seletorHora.appendChild(opcao);
    }

    seletorHora.value = String(horaEscolhida());

    seletorHora.addEventListener("change", async function() {
        try {
            localStorage.setItem(CHAVE_HORA, seletorHora.value);
        } catch {
            // a escolha vale só nesta sessão
        }

        try {
            await sincronizar();
            await atualizarTela();
        } catch (erro) {
            mostrar("Não foi possível atualizar o horário: " + erro.message);
        }
    });

    // Mantém o servidor em dia sempre que os dados mudam ou o app é aberto.
    let espera = null;

    function agendarSincronizacao() {
        clearTimeout(espera);
        espera = setTimeout(function() {
            sincronizar().catch(function() {
                // Sem internet agora: tenta de novo na próxima abertura.
            });
        }, 1500);
    }

    window.addEventListener("elos:salvo", agendarSincronizacao);

    document.addEventListener("visibilitychange", function() {
        if (document.visibilityState === "visible") { agendarSincronizacao(); }
    });

    window.elosAvisos = Object.freeze({ calcularAvisos, montarTexto });

    if (suportado()) {
        navigator.serviceWorker.ready.then(function() {
            atualizarTela();
            agendarSincronizacao();
        });
    } else {
        atualizarTela();
    }
})();
