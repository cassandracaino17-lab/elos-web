"use strict";

/*
 * Exportação e importação manual de backup.
 * - Com senha: AES-256-GCM, chave derivada da senha por PBKDF2-SHA256.
 * - Sem senha: JSON aberto, no mesmo formato do Elos desktop.
 * A senha nunca é guardada nem enviada a lugar nenhum.
 */
(function() {
    const FORMATO = "elos-backup-criptografado";
    const ITERACOES = 600000;
    const TAMANHO_MINIMO_SENHA = 8;

    const botaoExportar = document.getElementById("exportar-dados");
    const botaoImportar = document.getElementById("importar-dados");
    const campoArquivo = document.getElementById("arquivo-importacao");

    const dialogo = document.getElementById("dialogo-senha");
    const dialogoTitulo = document.getElementById("dialogo-titulo");
    const dialogoTexto = document.getElementById("dialogo-texto");
    const campoSenha = document.getElementById("dialogo-senha-1");
    const campoRepetir = document.getElementById("dialogo-senha-2");
    const blocoRepetir = document.getElementById("dialogo-repetir-bloco");
    const dialogoErro = document.getElementById("dialogo-erro");
    const botaoOk = document.getElementById("dialogo-ok");
    const botaoSemSenha = document.getElementById("dialogo-sem-senha");
    const botaoCancelar = document.getElementById("dialogo-cancelar");

    function hoje() {
        const d = new Date();
        const p = function(n) { return String(n).padStart(2, "0"); };
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }

    function baixar(texto, nome) {
        const blob = new Blob([texto], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = nome;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    }

    // ---------- Criptografia ----------

    function paraBase64(bytes) {
        let texto = "";
        const bloco = 0x8000;

        for (let i = 0; i < bytes.length; i += bloco) {
            texto += String.fromCharCode.apply(null, bytes.subarray(i, i + bloco));
        }

        return btoa(texto);
    }

    function deBase64(texto) {
        const binario = atob(texto);
        const bytes = new Uint8Array(binario.length);

        for (let i = 0; i < binario.length; i++) {
            bytes[i] = binario.charCodeAt(i);
        }

        return bytes;
    }

    function suportaCriptografia() {
        return !!(window.crypto && window.crypto.subtle);
    }

    async function derivarChave(senha, sal, iteracoes) {
        const material = await crypto.subtle.importKey(
            "raw",
            new TextEncoder().encode(senha),
            "PBKDF2",
            false,
            ["deriveKey"]
        );

        return crypto.subtle.deriveKey(
            { name: "PBKDF2", salt: sal, iterations: iteracoes, hash: "SHA-256" },
            material,
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
        );
    }

    async function criptografar(dados, senha) {
        const sal = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const chave = await derivarChave(senha, sal, ITERACOES);
        const cifrado = await crypto.subtle.encrypt(
            { name: "AES-GCM", iv },
            chave,
            new TextEncoder().encode(JSON.stringify(dados))
        );

        return {
            formato: FORMATO,
            versao: 1,
            kdf: "PBKDF2-SHA256",
            iteracoes: ITERACOES,
            sal: paraBase64(sal),
            iv: paraBase64(iv),
            dados: paraBase64(new Uint8Array(cifrado))
        };
    }

    function envelopeValido(e) {
        return (
            e && e.formato === FORMATO && e.versao === 1 &&
            Number.isSafeInteger(e.iteracoes) &&
            e.iteracoes >= 100000 && e.iteracoes <= 5000000 &&
            typeof e.sal === "string" && typeof e.iv === "string" &&
            typeof e.dados === "string"
        );
    }

    async function descriptografar(envelope, senha) {
        const chave = await derivarChave(
            senha,
            deBase64(envelope.sal),
            envelope.iteracoes
        );
        const aberto = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: deBase64(envelope.iv) },
            chave,
            deBase64(envelope.dados)
        );

        return JSON.parse(new TextDecoder().decode(aberto));
    }

    // ---------- Janela de senha ----------

    function pedirSenha(opcoes) {
        return new Promise(function(resolve) {
            let ocupado = false;

            dialogoTitulo.textContent = opcoes.titulo;
            dialogoTexto.textContent = opcoes.texto;
            campoSenha.value = "";
            campoRepetir.value = "";
            blocoRepetir.hidden = !opcoes.confirmar;
            botaoSemSenha.hidden = !opcoes.aoEscolherSemSenha;
            botaoOk.textContent = opcoes.rotuloOk;
            dialogoErro.textContent = "";

            function mostrarErro(texto) {
                dialogoErro.textContent = texto;
            }

            function definirOcupado(valor) {
                ocupado = valor;
                botaoOk.disabled = valor;
                botaoSemSenha.disabled = valor;
                botaoCancelar.disabled = valor;
                if (valor) {
                    mostrarErro("Processando, aguarde…");
                }
            }

            function fechar(resultado) {
                campoSenha.value = "";
                campoRepetir.value = "";
                if (dialogo.open) {
                    dialogo.close();
                }
                resolve(resultado);
            }

            async function executar(funcao) {
                definirOcupado(true);
                // dá tempo de o navegador pintar o aviso antes do cálculo pesado
                await new Promise(function(r) { setTimeout(r, 30); });

                let erro;
                try {
                    erro = await funcao();
                } catch (e) {
                    erro = "Algo deu errado: " + e.message;
                }

                definirOcupado(false);

                if (erro) {
                    mostrarErro(erro);
                    return;
                }

                fechar(true);
            }

            botaoOk.onclick = function() {
                if (ocupado) { return; }

                const senha = campoSenha.value;

                if (!senha) {
                    mostrarErro("Digite a senha.");
                    return;
                }

                if (opcoes.confirmar) {
                    if (senha.length < TAMANHO_MINIMO_SENHA) {
                        mostrarErro(`Use pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`);
                        return;
                    }
                    if (senha !== campoRepetir.value) {
                        mostrarErro("As senhas não são iguais.");
                        return;
                    }
                }

                executar(function() {
                    return opcoes.aoConfirmar(senha.normalize("NFC"));
                });
            };

            botaoSemSenha.onclick = function() {
                if (!ocupado) {
                    executar(opcoes.aoEscolherSemSenha);
                }
            };

            botaoCancelar.onclick = function() {
                if (!ocupado) { fechar(false); }
            };

            dialogo.oncancel = function(evento) {
                evento.preventDefault();
                if (!ocupado) { fechar(false); }
            };

            [campoSenha, campoRepetir].forEach(function(campo) {
                campo.onkeydown = function(evento) {
                    if (evento.key === "Enter") {
                        evento.preventDefault();
                        botaoOk.click();
                    }
                };
            });

            dialogo.showModal();
            campoSenha.focus();
        });
    }

    // ---------- Exportar ----------

    botaoExportar.addEventListener("click", async function() {
        try {
            const dados = await window.elosBanco.carregar();

            if (dados.length === 0) {
                alert("Ainda não há vínculos para exportar.");
                return;
            }

            if (!suportaCriptografia()) {
                if (confirm(
                    "Este navegador não permite proteger o backup com senha.\n\n" +
                    "Deseja exportar sem senha?"
                )) {
                    baixar(JSON.stringify(dados, null, 2), `elos-backup-${hoje()}.json`);
                }
                return;
            }

            await pedirSenha({
                titulo: "Proteger o backup",
                texto:
                    "Escolha uma senha para este arquivo. Você vai precisar dela " +
                    "para importar o backup. Se esquecer, não há como recuperar.",
                confirmar: true,
                rotuloOk: "Exportar com senha",
                aoConfirmar: async function(senha) {
                    const envelope = await criptografar(dados, senha);
                    baixar(JSON.stringify(envelope), `elos-backup-${hoje()}-protegido.json`);
                },
                aoEscolherSemSenha: async function() {
                    baixar(JSON.stringify(dados, null, 2), `elos-backup-${hoje()}.json`);
                }
            });
        } catch (erro) {
            alert("Não foi possível exportar os dados.\n\n" + erro.message);
        }
    });

    // ---------- Importar ----------

    botaoImportar.addEventListener("click", function() {
        campoArquivo.click();
    });

    campoArquivo.addEventListener("change", async function() {
        const arquivo = campoArquivo.files[0];
        campoArquivo.value = "";

        if (!arquivo) {
            return;
        }

        try {
            const texto = (await arquivo.text()).replace(/^\uFEFF/, "");
            let dados;

            try {
                dados = JSON.parse(texto);
            } catch {
                throw new Error("O arquivo não é um backup válido do Elos.");
            }

            if (dados && !Array.isArray(dados) && dados.formato === FORMATO) {
                if (!envelopeValido(dados)) {
                    throw new Error("O arquivo de backup protegido está danificado.");
                }

                if (!suportaCriptografia()) {
                    throw new Error("Este navegador não consegue abrir backups protegidos.");
                }

                let abertos = null;

                await pedirSenha({
                    titulo: "Backup protegido",
                    texto: "Digite a senha escolhida ao exportar este backup.",
                    confirmar: false,
                    rotuloOk: "Abrir backup",
                    aoConfirmar: async function(senha) {
                        try {
                            abertos = await descriptografar(dados, senha);
                        } catch {
                            return "Senha incorreta ou arquivo danificado.";
                        }
                    }
                });

                if (!abertos) {
                    return;
                }

                dados = abertos;
            }

            if (!Array.isArray(dados) || dados.length === 0) {
                throw new Error("O arquivo não contém vínculos válidos.");
            }

            window.elosBanco.validar(dados);

            const confirmou = confirm(
                `Importar ${dados.length} vínculos?\n\n` +
                "Todos os vínculos atualmente salvos neste dispositivo " +
                "serão substituídos. Essa operação não pode ser desfeita."
            );

            if (!confirmou) {
                return;
            }

            await window.elosBanco.salvar(dados);
            location.reload();
        } catch (erro) {
            alert("Não foi possível importar os dados.\n\n" + erro.message);
        }
    });
})();
