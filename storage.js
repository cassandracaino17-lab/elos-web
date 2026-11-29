"use strict";

/*
 * Elos Web — camada de armazenamento (IndexedDB).
 * Expõe window.elosBanco com a mesma interface do Elos desktop
 * (carregar / salvar), então o script.js funciona sem mudanças.
 * Os dados ficam apenas neste dispositivo e navegador.
 */
(function() {
    const NOME_BANCO = "elos";
    const VERSAO = 1;
    const LOJA = "vinculos";

    let conexao = null;

    function dataValida(data) {
        if (typeof data !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
            return false;
        }
        const r = new Date(`${data}T12:00:00Z`);
        return !Number.isNaN(r.getTime()) && r.toISOString().slice(0, 10) === data;
    }

    function validarVinculos(vinculos) {
        if (!Array.isArray(vinculos)) {
            throw new Error("Os vínculos precisam formar uma lista.");
        }

        vinculos.forEach(function(v, i) {
            if (
                !v || typeof v !== "object" || Array.isArray(v) ||
                typeof v.nome !== "string" || !v.nome.trim() ||
                typeof v.relacao !== "string" || !v.relacao.trim() ||
                !Number.isSafeInteger(v.frequencia) || v.frequencia < 1
            ) {
                throw new Error(`Dados inválidos no vínculo ${i + 1}.`);
            }
            if (v.aniversario && !dataValida(v.aniversario)) {
                throw new Error(`Aniversário inválido: ${v.nome}.`);
            }
            if (v.interacoes !== undefined && !Array.isArray(v.interacoes)) {
                throw new Error(`Histórico inválido: ${v.nome}.`);
            }
            if (v.eventos !== undefined && !Array.isArray(v.eventos)) {
                throw new Error(`Eventos inválidos: ${v.nome}.`);
            }
            (v.interacoes || []).forEach(function(it) {
                if (
                    !it || !dataValida(it.data) ||
                    (it.descricao !== undefined && typeof it.descricao !== "string")
                ) {
                    throw new Error(`Interação inválida: ${v.nome}.`);
                }
            });
            (v.eventos || []).forEach(function(ev) {
                if (
                    !ev || typeof ev.nome !== "string" || !ev.nome.trim() ||
                    !dataValida(ev.data) ||
                    (ev.recorrencia !== undefined &&
                        !["unica", "anual"].includes(ev.recorrencia))
                ) {
                    throw new Error(`Evento inválido: ${v.nome}.`);
                }
            });
        });
    }

    // Normaliza para o mesmo formato que o banco SQLite devolvia.
    function normalizar(v) {
        return {
            nome: v.nome,
            relacao: v.relacao,
            frequencia: v.frequencia,
            aniversario: v.aniversario || "",
            observacoes: v.observacoes || "",
            interacoes: (v.interacoes || []).map(function(it) {
                return { data: it.data, descricao: it.descricao || "" };
            }),
            eventos: (v.eventos || []).map(function(ev) {
                return {
                    nome: ev.nome,
                    data: ev.data,
                    recorrencia: ev.recorrencia || "unica"
                };
            })
        };
    }

    function abrirBanco() {
        if (conexao) {
            return Promise.resolve(conexao);
        }

        return new Promise(function(resolve, reject) {
            if (!window.indexedDB) {
                reject(new Error("Este navegador não oferece IndexedDB."));
                return;
            }

            const pedido = indexedDB.open(NOME_BANCO, VERSAO);

            pedido.onupgradeneeded = function() {
                const db = pedido.result;
                if (!db.objectStoreNames.contains(LOJA)) {
                    db.createObjectStore(LOJA, {
                        keyPath: "id",
                        autoIncrement: true
                    });
                }
            };

            pedido.onsuccess = function() {
                conexao = pedido.result;
                conexao.onversionchange = function() {
                    conexao.close();
                    conexao = null;
                };
                resolve(conexao);
            };

            pedido.onerror = function() {
                reject(pedido.error || new Error("Falha ao abrir o armazenamento."));
            };

            pedido.onblocked = function() {
                reject(new Error("Feche as outras abas do Elos e tente de novo."));
            };
        });
    }

    async function carregar() {
        const db = await abrirBanco();

        return new Promise(function(resolve, reject) {
            const pedido = db
                .transaction(LOJA, "readonly")
                .objectStore(LOJA)
                .getAll();

            pedido.onsuccess = function() {
                resolve(pedido.result.map(function(registro) {
                    const { id, ...dados } = registro;
                    return normalizar(dados);
                }));
            };
            pedido.onerror = function() { reject(pedido.error); };
        });
    }

    // Substitui tudo em uma única transação: ou grava tudo, ou nada.
    async function salvar(vinculos) {
        validarVinculos(vinculos);
        const db = await abrirBanco();

        return new Promise(function(resolve, reject) {
            const tx = db.transaction(LOJA, "readwrite");
            const loja = tx.objectStore(LOJA);

            loja.clear();
            vinculos.forEach(function(v) { loja.add(normalizar(v)); });

            tx.oncomplete = function() {
                window.dispatchEvent(new CustomEvent("elos:salvo"));
                resolve(true);
            };
            tx.onerror = function() { reject(tx.error); };
            tx.onabort = function() {
                reject(tx.error || new Error("Gravação cancelada."));
            };
        });
    }

    // Pede ao navegador para não apagar os dados sob pressão de espaço.
    if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(function() {});
    }

    window.elosBanco = Object.freeze({
        carregar,
        salvar,
        validar: validarVinculos
    });
})();
