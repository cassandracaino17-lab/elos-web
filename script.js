
const botaoAdicionar = document.getElementById("adicionar-vinculo");
const formulario = document.getElementById("formulario-vinculo");
const botaoCancelar = document.getElementById("cancelar-vinculo");
const listaVinculos = document.getElementById("lista-vinculos");
const listaLembretes = document.getElementById("lista-lembretes");

const campoNome = document.getElementById("nome");
const campoRelacao = document.getElementById("relacao");
const campoFrequencia = document.getElementById("frequencia");
const campoAniversario = document.getElementById("aniversario");
const campoObservacoes = document.getElementById("observacoes");

const tituloFormulario = document.getElementById("titulo-formulario");
const botaoSalvar = document.getElementById("salvar-vinculo");

let vinculos = [];
let indiceEdicao = null;
let dadosCarregados = false;
let salvamentoEmAndamento = false;
let interacaoPendente = null;

const seletorOrdenacao = document.getElementById("ordenar-vinculos");

botaoAdicionar.disabled = true;

function dataHoje() {
    const hoje = new Date();

    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, "0");
    const dia = String(hoje.getDate()).padStart(2, "0");

    return `${ano}-${mes}-${dia}`;
}

function dataValida(data) {
    if (
        typeof data !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data)
    ) {
        return false;
    }

    const resultado = new Date(`${data}T12:00:00Z`);

    return (
        !Number.isNaN(resultado.getTime()) &&
        resultado.toISOString().slice(0, 10) === data
    );
}

function formatarData(data) {
    if (!dataValida(data)) {
        return "Não registrada";
    }

    const [ano, mes, dia] = data.split("-");

    return `${dia}/${mes}/${ano}`;
}

function adicionarDias(data, quantidade) {
    const [ano, mes, dia] = data.split("-").map(Number);

    const resultado = new Date(Date.UTC(ano, mes - 1, dia));

    resultado.setUTCDate(
        resultado.getUTCDate() + Number(quantidade)
    );

    return resultado.toISOString().slice(0, 10);
}

function diasEntre(dataInicial, dataFinal) {
    const [ano1, mes1, dia1] = dataInicial.split("-").map(Number);
    const [ano2, mes2, dia2] = dataFinal.split("-").map(Number);

    const inicio = Date.UTC(ano1, mes1 - 1, dia1);
    const fim = Date.UTC(ano2, mes2 - 1, dia2);

    return Math.round((fim - inicio) / 86400000);
}

function dataNoAno(data, ano) {
    const [, mes, dia] = data.split("-").map(Number);

    if (mes === 2 && dia === 29) {
        const bissexto = (
            ano % 4 === 0 &&
            (ano % 100 !== 0 || ano % 400 === 0)
        );

        if (!bissexto) {
            return `${ano}-02-28`;
        }
    }

    return (
        `${ano}-` +
        `${String(mes).padStart(2, "0")}-` +
        `${String(dia).padStart(2, "0")}`
    );
}

function proximaDataAnual(data) {
    const hoje = dataHoje();
    let ano = Number(hoje.slice(0, 4));

    let proxima = dataNoAno(data, ano);

    if (proxima < hoje) {
        ano++;
        proxima = dataNoAno(data, ano);
    }

    return proxima;
}

function proximaDataEvento(evento) {
    if (evento.recorrencia === "anual") {
        if (evento.data > dataHoje()) {
            return evento.data;
        }

        return proximaDataAnual(evento.data);
    }

    return evento.data;
}

function descricaoPrazo(dias) {
    if (dias < 0) {
        const quantidade = Math.abs(dias);

        return (
            `Atrasado há ${quantidade} ` +
            (quantidade === 1 ? "dia" : "dias")
        );
    }

    if (dias === 0) {
        return "Hoje";
    }

    if (dias === 1) {
        return "Amanhã";
    }

    return `Em ${dias} dias`;
}

function criarTexto(tag, conteudo, pai, classe = "") {
    const elemento = document.createElement(tag);

    elemento.textContent = conteudo;

    if (classe) {
        elemento.className = classe;
    }

    pai.appendChild(elemento);

    return elemento;
}

function criarBotao(rotulo, classe, pai, acao) {
    const botao = document.createElement("button");

    botao.type = "button";
    botao.textContent = rotulo;
    botao.className = classe;

    botao.addEventListener("click", acao);

    pai.appendChild(botao);

    return botao;
}

async function carregarDados() {
    listaVinculos.replaceChildren();

    criarTexto(
        "p",
        "Carregando vínculos do armazenamento local...",
        listaVinculos
    );

    listaLembretes.replaceChildren();

    try {
        if (
            !window.elosBanco ||
            typeof window.elosBanco.carregar !== "function" ||
            typeof window.elosBanco.salvar !== "function"
        ) {
            throw new Error(
                "A comunicação com o banco de dados não está disponível."
            );
        }

        const dados = await window.elosBanco.carregar();

        if (!Array.isArray(dados)) {
            throw new Error(
                "O armazenamento local não retornou uma lista válida."
            );
        }

        vinculos = dados;
        dadosCarregados = true;
        botaoAdicionar.disabled = false;

        atualizarTudo();

        console.log(
            "Vínculos carregados do armazenamento local:",
            vinculos.length
        );
    } catch (erro) {
        dadosCarregados = false;
        botaoAdicionar.disabled = true;

        listaVinculos.replaceChildren();

        criarTexto(
            "p",
            "Erro ao carregar os vínculos. Nenhum dado foi alterado.",
            listaVinculos
        );

        listaLembretes.replaceChildren();

        criarTexto(
            "p",
            "Não foi possível consultar os lembretes.",
            listaLembretes,
            "mensagem-vazia"
        );

        console.error("Erro ao carregar armazenamento local:", erro);

        alert(
            "Não foi possível carregar os dados do armazenamento local.\n\n" +
            erro.message
        );
    }
}

async function salvarDados(novosVinculos) {
    if (!dadosCarregados) {
        alert("Aguarde o carregamento do banco de dados.");
        return false;
    }

    if (salvamentoEmAndamento) {
        alert("Aguarde a conclusão do salvamento anterior.");
        return false;
    }

    salvamentoEmAndamento = true;

    try {
        const resultado = await window.elosBanco.salvar(
            novosVinculos
        );

        if (resultado !== true) {
            throw new Error(
                "O banco não confirmou o salvamento."
            );
        }

        vinculos = novosVinculos;

        return true;
    } catch (erro) {
        console.error("Erro ao salvar armazenamento local:", erro);

        alert(
            "Não foi possível salvar os dados no armazenamento local.\n\n" +
            erro.message
        );

        return false;
    } finally {
        salvamentoEmAndamento = false;
    }
}

function abrirFormulario(indice = null) {
    if (!dadosCarregados || salvamentoEmAndamento) {
        return;
    }

    formulario.reset();
    indiceEdicao = indice;

    campoAniversario.max = dataHoje();

    if (indice === null) {
        tituloFormulario.textContent = "Novo vínculo";
        botaoSalvar.textContent = "Salvar vínculo";
    } else {
        const vinculo = vinculos[indice];

        campoNome.value = vinculo.nome || "";
        campoRelacao.value = vinculo.relacao || "";
        campoFrequencia.value = vinculo.frequencia || "";
        campoAniversario.value = vinculo.aniversario || "";
        campoObservacoes.value = vinculo.observacoes || "";

        tituloFormulario.textContent = "Editar vínculo";
        botaoSalvar.textContent = "Salvar alterações";
    }

    formulario.hidden = false;
    campoNome.focus();

    formulario.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });
}

function fecharFormulario() {
    if (salvamentoEmAndamento) {
        return;
    }

    formulario.reset();
    formulario.hidden = true;
    indiceEdicao = null;
}

botaoAdicionar.addEventListener("click", function() {
    abrirFormulario();
});

botaoCancelar.addEventListener("click", fecharFormulario);

formulario.addEventListener("submit", async function(evento) {
    evento.preventDefault();

    if (!dadosCarregados || salvamentoEmAndamento) {
        return;
    }

    const nome = campoNome.value.trim();
    const relacao = campoRelacao.value.trim();
    const frequencia = Number(campoFrequencia.value);
    const aniversario = campoAniversario.value;
    const observacoes = campoObservacoes.value.trim();

    if (
        !nome ||
        !relacao ||
        !Number.isSafeInteger(frequencia) ||
        frequencia < 1
    ) {
        alert("Preencha os campos obrigatórios corretamente.");
        return;
    }

    if (
        aniversario &&
        (!dataValida(aniversario) || aniversario > dataHoje())
    ) {
        alert("Informe uma data de nascimento válida.");
        return;
    }

    const dadosVinculo = {
        nome,
        relacao,
        frequencia,
        aniversario,
        observacoes
    };

    const novosVinculos = [...vinculos];

    if (indiceEdicao === null) {
        novosVinculos.push({
            ...dadosVinculo,
            interacoes: [],
            eventos: []
        });
    } else {
        novosVinculos[indiceEdicao] = {
            ...vinculos[indiceEdicao],
            ...dadosVinculo
        };
    }

    const salvou = await salvarDados(novosVinculos);

    if (!salvou) {
        return;
    }

    fecharFormulario();
    atualizarTudo();
});

async function excluirVinculo(indice) {
    if (!dadosCarregados || salvamentoEmAndamento) {
        return;
    }

    const vinculo = vinculos[indice];

    const confirmou = confirm(
        `Deseja excluir o vínculo com ${vinculo.nome}?\n\n` +
        "As interações e os eventos dessa pessoa também serão excluídos."
    );

    if (!confirmou) {
        return;
    }

    const novosVinculos = [...vinculos];
    novosVinculos.splice(indice, 1);

    const salvou = await salvarDados(novosVinculos);

    if (!salvou) {
        return;
    }

    fecharFormulario();
    atualizarTudo();
}

function obterHistorico(vinculo) {
    if (!Array.isArray(vinculo.interacoes)) {
        return [];
    }

    return [...vinculo.interacoes]
        .filter(function(interacao) {
            return (
                interacao &&
                dataValida(interacao.data) &&
                interacao.data <= dataHoje()
            );
        })
        .sort(function(a, b) {
            return b.data.localeCompare(a.data);
        });
}

function obterEventos(vinculo) {
    if (!Array.isArray(vinculo.eventos)) {
        return [];
    }

    return vinculo.eventos.filter(function(evento) {
        return (
            evento &&
            typeof evento.nome === "string" &&
            evento.nome.trim() &&
            dataValida(evento.data)
        );
    });
}

function criarFormularioInteracao(vinculo, indice, cartao) {
    const formInteracao = document.createElement("form");

    formInteracao.className = "formulario-interacao";
    formInteracao.hidden = true;

    criarBotao(
        "Registrar contato",
        "botao-interacao",
        cartao,
        function() {
            formInteracao.hidden = !formInteracao.hidden;
        }
    );

    const idData = `data-interacao-${indice}`;
    const idDescricao = `descricao-interacao-${indice}`;

    const labelData = document.createElement("label");
    labelData.htmlFor = idData;
    labelData.textContent = "Data do contato";

    const campoData = document.createElement("input");
    campoData.type = "date";
    campoData.id = idData;
    campoData.required = true;
    campoData.value = dataHoje();
    campoData.max = dataHoje();

    const labelDescricao = document.createElement("label");
    labelDescricao.htmlFor = idDescricao;
    labelDescricao.textContent = "Descrição (opcional)";

    const campoDescricao = document.createElement("textarea");
    campoDescricao.id = idDescricao;
    campoDescricao.maxLength = 200;
    campoDescricao.placeholder = "Ex.: Conversamos por telefone";

    const acoes = document.createElement("div");
    acoes.className = "acoes-formulario";

    const botaoSalvarContato = document.createElement("button");
    botaoSalvarContato.type = "submit";
    botaoSalvarContato.className = "botao-salvar-interacao";
    botaoSalvarContato.textContent = "Salvar contato";

    acoes.appendChild(botaoSalvarContato);

    criarBotao(
        "Cancelar",
        "botao-cancelar-interacao",
        acoes,
        function() {
            formInteracao.reset();
            formInteracao.hidden = true;
        }
    );

    formInteracao.append(
        labelData,
        campoData,
        labelDescricao,
        campoDescricao,
        acoes
    );

    cartao.appendChild(formInteracao);

    if (interacaoPendente === indice) {
        interacaoPendente = null;
        formInteracao.hidden = false;

        setTimeout(function() {
            cartao.scrollIntoView({ block: "center" });
            campoData.focus();
        }, 0);
    }

    formInteracao.addEventListener(
        "submit",
        async function(evento) {
            evento.preventDefault();

            if (salvamentoEmAndamento) {
                return;
            }

            const data = campoData.value;
            const descricao = campoDescricao.value.trim();

            if (!dataValida(data) || data > dataHoje()) {
                alert(
                    "Escolha uma data válida que não seja futura."
                );
                return;
            }

            const anteriores = Array.isArray(vinculo.interacoes)
                ? vinculo.interacoes
                : [];

            const novosVinculos = [...vinculos];

            novosVinculos[indice] = {
                ...vinculo,
                interacoes: [
                    ...anteriores,
                    { data, descricao }
                ]
            };

            const salvou = await salvarDados(novosVinculos);

            if (salvou) {
                atualizarTudo();
            }
        }
    );
}

function criarFormularioEvento(vinculo, indice, cartao) {
    const formEvento = document.createElement("form");

    formEvento.className = "formulario-evento";
    formEvento.hidden = true;

    criarBotao(
        "Adicionar evento",
        "botao-evento",
        cartao,
        function() {
            formEvento.hidden = !formEvento.hidden;
        }
    );

    const labelNome = document.createElement("label");
    labelNome.htmlFor = `nome-evento-${indice}`;
    labelNome.textContent = "Nome do evento";

    const campoNomeEvento = document.createElement("input");
    campoNomeEvento.type = "text";
    campoNomeEvento.id = `nome-evento-${indice}`;
    campoNomeEvento.placeholder = "Ex.: Formatura";
    campoNomeEvento.maxLength = 100;
    campoNomeEvento.required = true;

    const labelData = document.createElement("label");
    labelData.htmlFor = `data-evento-${indice}`;
    labelData.textContent = "Data do evento";

    const campoDataEvento = document.createElement("input");
    campoDataEvento.type = "date";
    campoDataEvento.id = `data-evento-${indice}`;
    campoDataEvento.required = true;

    const labelRecorrencia = document.createElement("label");
    labelRecorrencia.htmlFor = `recorrencia-${indice}`;
    labelRecorrencia.textContent = "Repetição";

    const campoRecorrencia = document.createElement("select");
    campoRecorrencia.id = `recorrencia-${indice}`;

    const opcaoUnica = document.createElement("option");
    opcaoUnica.value = "unica";
    opcaoUnica.textContent = "Não repetir";

    const opcaoAnual = document.createElement("option");
    opcaoAnual.value = "anual";
    opcaoAnual.textContent = "Todos os anos";

    campoRecorrencia.append(opcaoUnica, opcaoAnual);

    const acoes = document.createElement("div");
    acoes.className = "acoes-formulario";

    const botaoSalvarEvento = document.createElement("button");
    botaoSalvarEvento.type = "submit";
    botaoSalvarEvento.className = "botao-salvar-evento";
    botaoSalvarEvento.textContent = "Salvar evento";

    acoes.appendChild(botaoSalvarEvento);

    criarBotao(
        "Cancelar",
        "botao-cancelar-evento",
        acoes,
        function() {
            formEvento.reset();
            formEvento.hidden = true;
        }
    );

    formEvento.append(
        labelNome,
        campoNomeEvento,
        labelData,
        campoDataEvento,
        labelRecorrencia,
        campoRecorrencia,
        acoes
    );

    cartao.appendChild(formEvento);

    formEvento.addEventListener(
        "submit",
        async function(evento) {
            evento.preventDefault();

            if (salvamentoEmAndamento) {
                return;
            }

            const nome = campoNomeEvento.value.trim();
            const data = campoDataEvento.value;
            const recorrencia = campoRecorrencia.value;

            if (!nome || !dataValida(data)) {
                alert(
                    "Preencha os dados do evento corretamente."
                );
                return;
            }

            const eventosAnteriores = Array.isArray(vinculo.eventos)
                ? vinculo.eventos
                : [];

            const novosVinculos = [...vinculos];

            novosVinculos[indice] = {
                ...vinculo,
                eventos: [
                    ...eventosAnteriores,
                    { nome, data, recorrencia }
                ]
            };

            const salvou = await salvarDados(novosVinculos);

            if (salvou) {
                atualizarTudo();
            }
        }
    );
}

async function excluirEvento(indiceVinculo, indiceEvento) {
    if (salvamentoEmAndamento) {
        return;
    }

    const vinculo = vinculos[indiceVinculo];
    const evento = vinculo.eventos[indiceEvento];

    if (!confirm(`Deseja excluir o evento "${evento.nome}"?`)) {
        return;
    }

    const novosVinculos = [...vinculos];

    novosVinculos[indiceVinculo] = {
        ...vinculo,
        eventos: vinculo.eventos.filter(function(item, indice) {
            return indice !== indiceEvento;
        })
    };

    const salvou = await salvarDados(novosVinculos);

    if (salvou) {
        atualizarTudo();
    }
}

function criarSecaoEventos(vinculo, indiceVinculo, cartao) {
    const eventos = Array.isArray(vinculo.eventos)
        ? vinculo.eventos
        : [];

    if (eventos.length === 0) {
        return;
    }

    const secao = document.createElement("div");
    secao.className = "secao-eventos";

    criarTexto("h4", "Eventos personalizados", secao);

    eventos.forEach(function(evento, indiceEvento) {
        if (
            !evento ||
            typeof evento.nome !== "string" ||
            !dataValida(evento.data)
        ) {
            return;
        }

        const item = document.createElement("div");
        item.className = "item-evento";

        criarTexto("strong", evento.nome, item);

        const recorrencia = evento.recorrencia === "anual"
            ? "Anual"
            : "Evento único";

        criarTexto(
            "p",
            `${formatarData(evento.data)} · ${recorrencia}`,
            item
        );

        const proxima = proximaDataEvento(evento);

        if (proxima >= dataHoje()) {
            criarTexto(
                "p",
                `Próxima data: ${formatarData(proxima)}`,
                item
            );
        } else {
            criarTexto("p", "Data já passou", item);
        }

        criarBotao(
            "Excluir evento",
            "botao-excluir-evento",
            item,
            function() {
                excluirEvento(indiceVinculo, indiceEvento);
            }
        );

        secao.appendChild(item);
    });

    cartao.appendChild(secao);
}

function criarHistorico(historico, cartao, vinculo, indice) {
    if (historico.length === 0) {
        return;
    }

    const secao = document.createElement("div");
    secao.className = "historico-interacoes";

    criarTexto(
        "h4",
        `Histórico de contatos (${historico.length})`,
        secao
    );

    const listaHistorico = document.createElement("div");
    secao.appendChild(listaHistorico);

    let mostrarTodos = false;

    function renderizarHistorico() {
        listaHistorico.replaceChildren();

        const visiveis = mostrarTodos
            ? historico
            : historico.slice(0, 3);

        visiveis.forEach(function(interacao) {
            const item = document.createElement("div");
            item.className = "item-historico";

            criarTexto(
                "strong",
                formatarData(interacao.data),
                item
            );

            if (interacao.descricao) {
                criarTexto(
                    "p",
                    interacao.descricao,
                    item
                );
            }

            criarBotao(
                "Excluir contato",
                "botao-excluir-interacao",
                item,
                function() {
                    excluirInteracao(vinculo, indice, interacao);
                }
            );

            listaHistorico.appendChild(item);
        });
    }

    renderizarHistorico();

    if (historico.length > 3) {
        criarBotao(
            "Ver todo o histórico",
            "botao-ver-historico",
            secao,
            function(evento) {
                mostrarTodos = !mostrarTodos;

                evento.currentTarget.textContent = mostrarTodos
                    ? "Mostrar menos"
                    : "Ver todo o histórico";

                renderizarHistorico();
            }
        );
    }

    cartao.appendChild(secao);
}

function calcularPrazo(vinculo) {
    const historico = obterHistorico(vinculo);

    if (historico.length === 0) {
        return null;
    }

    const proximaData = adicionarDias(
        historico[0].data,
        vinculo.frequencia
    );

    return {
        proximaData,
        dias: diasEntre(dataHoje(), proximaData)
    };
}

function textoContagem(dias) {
    if (dias > 1) {
        return `Faltam ${dias} dias para o próximo contato`;
    }

    if (dias === 1) {
        return "Falta 1 dia para o próximo contato";
    }

    if (dias === 0) {
        return "O contato está previsto para hoje";
    }

    const atraso = Math.abs(dias);

    return (
        `Contato atrasado há ${atraso} ` +
        (atraso === 1 ? "dia" : "dias")
    );
}

function compararNomes(a, b) {
    return a.vinculo.nome.localeCompare(
        b.vinculo.nome,
        "pt-BR",
        { sensitivity: "base" }
    );
}

// Mantém o índice original de cada vínculo: editar, excluir e
// registrar contato continuam apontando para o vínculo certo.
function obterOrdemExibicao() {
    const modo = seletorOrdenacao
        ? seletorOrdenacao.value
        : "prazo";

    const itens = vinculos.map(function(vinculo, indice) {
        return { vinculo, indice };
    });

    if (modo === "cadastro") {
        return itens;
    }

    if (modo === "nome") {
        return itens.sort(compararNomes);
    }

    return itens.sort(function(a, b) {
        const prazoA = calcularPrazo(a.vinculo);
        const prazoB = calcularPrazo(b.vinculo);

        if (prazoA && prazoB) {
            if (prazoA.dias !== prazoB.dias) {
                return prazoA.dias - prazoB.dias;
            }
        } else if (prazoA) {
            return -1;
        } else if (prazoB) {
            return 1;
        }

        return compararNomes(a, b);
    });
}

async function excluirInteracao(vinculo, indice, interacao) {
    if (!dadosCarregados || salvamentoEmAndamento) {
        return;
    }

    const posicao = Array.isArray(vinculo.interacoes)
        ? vinculo.interacoes.indexOf(interacao)
        : -1;

    if (posicao === -1) {
        return;
    }

    const descricao = interacao.descricao
        ? `\n"${interacao.descricao}"`
        : "";

    const confirmou = confirm(
        `Deseja excluir o contato de ${formatarData(interacao.data)} ` +
        `com ${vinculo.nome}?${descricao}\n\n` +
        "O último contato e a próxima data prevista serão recalculados."
    );

    if (!confirmou) {
        return;
    }

    const novoVinculo = {
        ...vinculo,
        interacoes: vinculo.interacoes.filter(function(_, i) {
            return i !== posicao;
        })
    };

    const novosVinculos = [...vinculos];
    novosVinculos[indice] = novoVinculo;

    const salvou = await salvarDados(novosVinculos);

    if (!salvou) {
        return;
    }

    atualizarTudo();

    if (obterHistorico(novoVinculo).length === 0) {
        setTimeout(function() {
            const registrar = confirm(
                `${novoVinculo.nome} não tem mais nenhum contato registrado.\n\n` +
                "Deseja registrar um primeiro contato agora?"
            );

            if (registrar) {
                interacaoPendente = indice;
                atualizarTudo();
            }
        }, 50);
    }
}

function atualizarLista() {
    listaVinculos.replaceChildren();

    if (vinculos.length === 0) {
        criarTexto(
            "p",
            "Nenhum vínculo cadastrado ainda.",
            listaVinculos
        );

        return;
    }

    obterOrdemExibicao().forEach(function({ vinculo, indice }) {
        const cartao = document.createElement("article");
        cartao.className = "cartao-vinculo";

        criarTexto("h3", vinculo.nome, cartao);

        const unidade = vinculo.frequencia === 1
            ? "dia"
            : "dias";

        criarTexto(
            "p",
            `${vinculo.relacao} · Contato desejado: a cada ${vinculo.frequencia} ${unidade}`,
            cartao
        );

        if (
            vinculo.aniversario &&
            dataValida(vinculo.aniversario)
        ) {
            const proximoAniversario = proximaDataAnual(
                vinculo.aniversario
            );

            criarTexto(
                "p",
                `Nascimento: ${formatarData(vinculo.aniversario)}`,
                cartao
            );

            criarTexto(
                "p",
                `Próximo aniversário: ${formatarData(proximoAniversario)}`,
                cartao
            );
        }

        if (vinculo.observacoes) {
            const caixa = document.createElement("div");
            caixa.className = "informacoes-pessoais";

            criarTexto(
                "h4",
                "Informações pessoais",
                caixa
            );

            criarTexto(
                "p",
                vinculo.observacoes,
                caixa
            );

            cartao.appendChild(caixa);
        }

        const historico = obterHistorico(vinculo);

        let mensagemStatus = "Sem contatos registrados";
        let classeStatus = "status-neutro";

        if (historico.length > 0) {
            const ultimaData = historico[0].data;

            const proximaData = adicionarDias(
                ultimaData,
                vinculo.frequencia
            );

            criarTexto(
                "p",
                `Último contato: ${formatarData(ultimaData)}`,
                cartao
            );

            criarTexto(
                "p",
                `Próximo contato desejado: ${formatarData(proximaData)}`,
                cartao
            );

            if (proximaData < dataHoje()) {
                mensagemStatus = "Contato atrasado";
                classeStatus = "status-atrasado";
            } else if (proximaData === dataHoje()) {
                mensagemStatus = "Contato previsto para hoje";
                classeStatus = "status-hoje";
            } else {
                mensagemStatus = "Contato em dia";
                classeStatus = "status-em-dia";
            }
        } else {
            criarTexto(
                "p",
                "Último contato: não registrado",
                cartao
            );

            criarTexto(
                "p",
                "Próximo contato: após o primeiro registro",
                cartao
            );
        }

        const prazo = calcularPrazo(vinculo);

        if (prazo) {
            criarTexto(
                "p",
                textoContagem(prazo.dias),
                cartao,
                "contagem-regressiva " +
                classeStatus.replace("status-", "contagem-")
            );

            if (prazo.dias < 0) {
                cartao.classList.add("cartao-atrasado");
            } else if (prazo.dias === 0) {
                cartao.classList.add("cartao-hoje");
            }
        }

        criarTexto(
            "span",
            mensagemStatus,
            cartao,
            `status-vinculo ${classeStatus}`
        );

        const acoes = document.createElement("div");
        acoes.className = "acoes-vinculo";

        criarBotao(
            "Editar vínculo",
            "botao-editar",
            acoes,
            function() {
                abrirFormulario(indice);
            }
        );

        criarBotao(
            "Excluir vínculo",
            "botao-excluir",
            acoes,
            function() {
                excluirVinculo(indice);
            }
        );

        cartao.appendChild(acoes);

        criarFormularioInteracao(vinculo, indice, cartao);
        criarFormularioEvento(vinculo, indice, cartao);
        criarSecaoEventos(vinculo, indice, cartao);
        criarHistorico(historico, cartao, vinculo, indice);

        listaVinculos.appendChild(cartao);
    });
}

function atualizarLembretes() {
    listaLembretes.replaceChildren();

    const lembretes = [];
    const hoje = dataHoje();

    vinculos.forEach(function(vinculo) {
        const historico = obterHistorico(vinculo);

        if (historico.length > 0) {
            const proximaData = adicionarDias(
                historico[0].data,
                vinculo.frequencia
            );

            const dias = diasEntre(hoje, proximaData);

            if (dias <= 0) {
                lembretes.push({
                    titulo: `Entrar em contato com ${vinculo.nome}`,
                    detalhes:
                        `${descricaoPrazo(dias)} · ` +
                        `Contato desejado: ${formatarData(proximaData)}`,
                    dias
                });
            }
        }

        if (
            vinculo.aniversario &&
            dataValida(vinculo.aniversario)
        ) {
            const proximaData = proximaDataAnual(
                vinculo.aniversario
            );

            const dias = diasEntre(hoje, proximaData);

            if (dias >= 0 && dias <= 7) {
                lembretes.push({
                    titulo: `Aniversário de ${vinculo.nome}`,
                    detalhes:
                        `${descricaoPrazo(dias)} · ` +
                        formatarData(proximaData),
                    dias
                });
            }
        }

        obterEventos(vinculo).forEach(function(evento) {
            const proximaData = proximaDataEvento(evento);
            const dias = diasEntre(hoje, proximaData);

            if (dias >= 0 && dias <= 7) {
                lembretes.push({
                    titulo: `${evento.nome} — ${vinculo.nome}`,
                    detalhes:
                        `${descricaoPrazo(dias)} · ` +
                        formatarData(proximaData),
                    dias
                });
            }
        });
    });

    lembretes.sort(function(a, b) {
        return a.dias - b.dias;
    });

    if (lembretes.length === 0) {
        criarTexto(
            "p",
            "Nenhum lembrete pendente ou evento nos próximos 7 dias.",
            listaLembretes,
            "mensagem-vazia"
        );

        return;
    }

    lembretes.forEach(function(lembrete) {
        const cartao = document.createElement("article");

        cartao.className = "lembrete";

        if (lembrete.dias < 0) {
            cartao.classList.add("lembrete-atrasado");
        } else if (lembrete.dias === 0) {
            cartao.classList.add("lembrete-hoje");
        }

        criarTexto("h3", lembrete.titulo, cartao);
        criarTexto("p", lembrete.detalhes, cartao);

        listaLembretes.appendChild(cartao);
    });
}

function atualizarTudo() {
    atualizarLista();
    atualizarLembretes();
}

try {
    const salvo = localStorage.getItem("elos-ordenacao");

    if (["prazo", "cadastro", "nome"].includes(salvo)) {
        seletorOrdenacao.value = salvo;
    }
} catch {
    // Sem armazenamento disponível: segue com a ordenação padrão.
}

seletorOrdenacao.addEventListener("change", function() {
    try {
        localStorage.setItem("elos-ordenacao", seletorOrdenacao.value);
    } catch {
        // Preferência não será lembrada, mas a ordenação funciona.
    }

    atualizarLista();
});

carregarDados();
