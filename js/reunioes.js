import { supabaseUrl, supabaseKey } from "./reunioes-config.js";

const INSTANCIAS = {
    conselho: "Conselho da FEPESCA",
    nde: "NDE da FEPESCA",
};
const COLEGIADOS = {
    conselho: "Conselho Deliberativo da Faculdade de Engenharia de Pesca",
    nde: "Núcleo Docente Estruturante da Faculdade de Engenharia de Pesca",
};
const TIPOS = { pauta: "pauta", informe: "informe" };
const TABELAS = {
    reunioes: "redator_reunioes",
    organizadores: "redator_organizadores",
    acessos: "redator_reuniao_acessos",
    itens: "redator_reuniao_itens",
};
const CAMPOS_REUNIAO = "id,instancia,titulo,data,hora,local_reuniao,criada_por";
const CAMPOS_ITEM = "id,tipo,titulo,descricao,versao";
const reuniaoId = new URLSearchParams(location.search).get("reuniao");
const abrirFormulario = !reuniaoId && location.hash === "#nova-reuniao";
const porId = (id) => document.getElementById(id);

let cliente;
let usuario;
let reuniao;
let papel;
let reunioes = [];
let itens = [];
let lendo = false;
let versaoLeitura = 0;
let itemEditando;
let tipoEditando;

function status(mensagem = "", erro = false, alvo = "status") {
    const elemento = porId(alvo);
    elemento.textContent = mensagem;
    elemento.hidden = !mensagem;
    elemento.dataset.erro = String(erro);
    delete elemento.dataset.sincronizacao;
}

function valor(resposta) {
    if (resposta.error) throw resposta.error;
    return resposta.data;
}

function elemento(tag, texto, classe) {
    const node = document.createElement(tag);
    if (texto) node.textContent = texto;
    if (classe) node.className = classe;
    return node;
}

function botao(texto, acao, classe = "btn small") {
    const node = elemento("button", texto, classe);
    node.type = "button";
    node.addEventListener("click", acao);
    return node;
}

function linkReuniao(id) {
    const url = new URL("reunioes.html", location.href);
    url.searchParams.set("reuniao", id);
    return url.href;
}

function renderLista(id, linhas, desenhar, vazio) {
    const lista = porId(id);
    // Evita substituir os botões enquanto alguém navega pelo teclado.
    const assinatura = JSON.stringify(linhas);
    if (lista.dataset.assinatura === assinatura) return;
    lista.replaceChildren(...(linhas.length ? linhas.map(desenhar) : [elemento("li", vazio, "helper")]));
    lista.dataset.assinatura = assinatura;
}

function formatarData(data) {
    return data.split("-").reverse().join("/");
}

function metadados(registro) {
    return [
        formatarData(registro.data),
        registro.hora?.slice(0, 5),
        registro.local_reuniao,
    ].filter(Boolean).join(" · ");
}

function renderHistorico() {
    const filtro = porId("filtro").value;
    const filtradas = filtro ? reunioes.filter((r) => r.instancia === filtro) : reunioes;
    renderLista("lista", filtradas, (registro) => {
        const li = elemento("li");
        const link = elemento("a", registro.titulo);
        link.href = linkReuniao(registro.id);
        li.append(link, elemento("p", `${INSTANCIAS[registro.instancia]} · ${metadados(registro)}`, "helper"));
        return li;
    }, "Nenhuma reunião disponível nesta instância.");
}

async function carregarHistorico() {
    const [lista, organizadores] = await Promise.all([
        cliente.from(TABELAS.reunioes).select(CAMPOS_REUNIAO)
            .order("data", { ascending: false }).order("id"),
        cliente.from(TABELAS.organizadores).select("instancia"),
    ]);
    reunioes = valor(lista);
    const instancias = valor(organizadores);
    const form = porId("nova-reuniao");
    const opcoes = instancias.map(({ instancia }) => new Option(INSTANCIAS[instancia], instancia));
    if (opcoes.length > 1) {
        const escolha = new Option("Selecione a instância", "", true, true);
        escolha.disabled = true;
        opcoes.unshift(escolha);
    }
    form.elements.instancia.replaceChildren(...opcoes);
    form.hidden = !instancias.length;
    porId("historico").hidden = false;
    renderHistorico();
    if (abrirFormulario) {
        if (form.hidden) status("Sua conta tem acesso às reuniões autorizadas. Para criar uma reunião, é preciso ter permissão de organização.", true);
        else porId("titulo-nova-reuniao").focus();
    }
}

function podeEditar() {
    return papel === "dono" || papel === "edicao";
}

function renderItens() {
    for (const [tipo, id, vazio] of [
        ["pauta", "pautas", "Nenhuma pauta cadastrada."],
        ["informe", "informes", "Nenhum informe cadastrado."],
    ]) {
        const linhas = itens.filter((item) => item.tipo === tipo);
        renderLista(id, linhas.map((item) => ({ ...item, editavel: podeEditar() })), (item) => {
            const li = elemento("li");
            const barra = elemento("div", "", "reunioes-barra");
            barra.append(elemento("h4", item.titulo));
            if (item.editavel) barra.append(botao("Editar", () => abrirEditor(tipo, item)));
            li.append(barra);
            if (item.descricao) li.append(elemento("p", item.descricao));
            return li;
        }, vazio);
    }
}

function renderAcessos(acessos) {
    renderLista("convidados", acessos, (acesso) => {
        const li = elemento("li", "", "reunioes-barra");
        li.append(
            elemento("span", `${acesso.email} · ${acesso.papel === "edicao" ? "Edição" : "Consulta"}`),
            botao("Remover acesso", async () => {
                if (!confirm(`Remover o acesso de ${acesso.email} a esta reunião?`)) return;
                await executar(async () => {
                    valor(await cliente.from(TABELAS.acessos).delete().eq("reuniao_id", reuniao.id).eq("email", acesso.email));
                    await carregarReuniao();
                    status("Acesso removido.");
                });
            }),
        );
        return li;
    }, "Nenhum acesso adicional autorizado.");
}

function linkRedator(id) {
    const url = new URL("./", location.href);
    url.searchParams.set("reuniao", id);
    return url.href;
}

function renderReuniao(registro, acessos) {
    papel = registro.criada_por === usuario.id ? "dono" : acessos[0]?.papel;
    porId("instancia").textContent = INSTANCIAS[registro.instancia];
    porId("titulo").textContent = registro.titulo;
    porId("metadados").textContent = metadados(registro);
    porId("reuniao").hidden = false;
    const redator = porId("abrir-redator");
    if (podeEditar()) {
        redator.href = linkRedator(registro.id);
        redator.textContent = "Abrir esta reunião no Redator";
    } else {
        redator.href = "./";
        redator.textContent = "Redator de Atas";
    }
    porId("acessos").hidden = papel !== "dono";
    porId("dados-reuniao").hidden = papel !== "dono";
    porId("exportar-sessao").hidden = !podeEditar();
    document.querySelectorAll("[data-novo]").forEach((control) => { control.hidden = !podeEditar(); });
    if (!podeEditar() && porId("editor").open) porId("editor").close();
    renderItens();
    if (papel === "dono") {
        renderAcessos(acessos);
        if (!porId("dados-reuniao").open) {
            const form = porId("editar-reuniao");
            for (const nome of ["titulo", "data", "hora", "local_reuniao"]) {
                form.elements[nome].value = nome === "hora" ? registro.hora?.slice(0, 5) ?? "" : registro[nome] ?? "";
            }
        }
    }
}

async function carregarReuniao() {
    const rodada = ++versaoLeitura;
    const conta = usuario;
    const registro = valor(await cliente.from(TABELAS.reunioes).select(CAMPOS_REUNIAO).eq("id", reuniaoId).maybeSingle());
    if (rodada !== versaoLeitura || usuario !== conta) return;
    if (!registro) {
        reuniao = null;
        itens = [];
        porId("editor").close();
        porId("reuniao").hidden = true;
        status("Esta reunião não está disponível para a sua conta.", true);
        return;
    }
    let consultaAcessos = cliente.from(TABELAS.acessos).select("email,papel").eq("reuniao_id", registro.id);
    if (registro.criada_por !== conta.id) consultaAcessos = consultaAcessos.eq("email", conta.email.toLowerCase());
    const [lista, acessos] = await Promise.all([
        cliente.from(TABELAS.itens).select(CAMPOS_ITEM).eq("reuniao_id", registro.id)
            .order("criado_em").order("id"),
        consultaAcessos.order("email"),
    ]);
    if (rodada !== versaoLeitura || usuario !== conta) return;
    itens = valor(lista);
    const permitidos = valor(acessos);
    if (!reuniao) status();
    reuniao = registro;
    renderReuniao(registro, permitidos);
}

async function sincronizar() {
    if (!usuario || !reuniaoId || lendo || document.hidden) return;
    lendo = true;
    try {
        await carregarReuniao();
        if (reuniao && porId("status").dataset.sincronizacao === "true") status();
    } catch {
        status("As atualizações estão temporariamente indisponíveis. Tentando de novo…", true);
        porId("status").dataset.sincronizacao = "true";
    } finally {
        lendo = false;
    }
}

async function aplicarSessao(sessao) {
    const novaConta = sessao?.user ?? null;
    if (usuario?.id === novaConta?.id && usuario !== undefined) return;
    usuario = novaConta;
    status();
    porId("login").hidden = Boolean(usuario);
    porId("sair").hidden = !usuario;
    porId("historico").hidden = true;
    porId("reuniao").hidden = true;
    porId("abrir-redator").href = "./";
    porId("abrir-redator").textContent = "Redator de Atas";
    porId("editor").close();
    reuniao = null;
    itens = [];
    reunioes = [];
    if (!usuario) return;
    if (!reuniaoId) {
        await carregarHistorico();
    } else if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reuniaoId)) {
        await carregarReuniao();
    } else {
        status("O link desta reunião é inválido.", true);
    }
}

async function executar(acao, { control, alvo = "status", erro = "Não foi possível concluir a operação. Tente novamente." } = {}) {
    if (control?.disabled) return;
    if (control) control.disabled = true;
    status("", false, alvo);
    try {
        await acao();
    } catch (falha) {
        console.warn(falha.code ?? falha.name ?? "Erro ao acessar as reuniões");
        status(erro, true, alvo);
    } finally {
        if (control) control.disabled = false;
    }
}

function aoEnviar(id, acao, opcoes = {}) {
    const form = porId(id);
    form.addEventListener("submit", (evento) => {
        evento.preventDefault();
        const campos = new FormData(form);
        void executar(() => acao(campos, form), { control: evento.submitter, ...opcoes });
    });
}

function camposReuniao(campos) {
    return {
        titulo: campos.get("titulo").trim(),
        data: campos.get("data"),
        hora: campos.get("hora") || null,
        local_reuniao: campos.get("local_reuniao").trim(),
    };
}

function abrirEditor(tipo, item) {
    if (!podeEditar()) return;
    tipoEditando = tipo;
    itemEditando = item;
    const form = porId("editar-item");
    form.elements.titulo.value = item?.titulo ?? "";
    form.elements.descricao.value = item?.descricao ?? "";
    porId("editor-titulo").textContent = `${item ? "Editar" : "Adicionar"} ${TIPOS[tipo]}`;
    porId("excluir-item").hidden = !item;
    status("", false, "editor-status");
    porId("editor").showModal();
}

function conflito() {
    status("Este item mudou enquanto você editava. Seu texto continua aqui. Reabra o item para consultar a versão atual antes de salvar.", true, "editor-status");
}

function exportarSessao() {
    const secao = (tipo) => itens.filter((item) => item.tipo === tipo)
        .map((item) => ({ id: item.id, title: item.titulo, text: item.descricao }));
    const sessao = {
        version: 2,
        tema: document.body.dataset.theme,
        meta: {
            titulo: COLEGIADOS[reuniao.instancia],
            data: reuniao.data,
            horaIni: reuniao.hora?.slice(0, 5),
            local: reuniao.local_reuniao,
        },
        pautas: secao("pauta"),
        informes: secao("informe"),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(sessao, null, 2)], { type: "application/json" }));
    const link = elemento("a");
    link.href = url;
    link.download = `sessao-${reuniao.instancia}-${reuniao.data}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status("Sessão baixada. Use Importar Sessão no Redator de Atas para preparar a ata.");
}

function ligarControles() {
    porId("filtro").addEventListener("change", renderHistorico);
    porId("sair").addEventListener("click", (e) => executar(async () => valor(await cliente.auth.signOut({ scope: "local" })), { control: e.currentTarget }));
    aoEnviar("login", async (campos, form) => {
        valor(await cliente.auth.signInWithPassword({ email: campos.get("email").trim(), password: campos.get("senha") }));
        form.reset();
    }, { erro: "Não foi possível entrar. Confira o e-mail e a senha da conta autorizada." });
    aoEnviar("nova-reuniao", async (campos) => {
        const criada = valor(await cliente.from(TABELAS.reunioes)
            .insert({ ...camposReuniao(campos), instancia: campos.get("instancia") }).select("id").single());
        location.assign(abrirFormulario ? linkRedator(criada.id) : linkReuniao(criada.id));
    });
    aoEnviar("editar-reuniao", async (campos) => {
        valor(await cliente.from(TABELAS.reunioes).update(camposReuniao(campos)).eq("id", reuniao.id).select("id").single());
        porId("dados-reuniao").open = false;
        await carregarReuniao();
        status("Dados da reunião salvos.");
    });
    aoEnviar("convidar", async (campos, form) => {
        const email = campos.get("email").trim().toLowerCase();
        if (email === usuario.email.toLowerCase()) {
            status("Sua conta já administra esta reunião.");
            return;
        }
        valor(await cliente.from(TABELAS.acessos)
            .upsert({ reuniao_id: reuniao.id, email, papel: campos.get("papel") }, { onConflict: "reuniao_id,email" }));
        form.reset();
        await carregarReuniao();
        status("Acesso autorizado. Compartilhe o link da reunião com essa pessoa.");
    });
    porId("copiar-link").addEventListener("click", (e) => executar(async () => {
        await navigator.clipboard.writeText(linkReuniao(reuniao.id));
        status("Link da reunião copiado.");
    }, { control: e.currentTarget, erro: "Copie o endereço da reunião pela barra do navegador." }));
    porId("exportar-sessao").addEventListener("click", exportarSessao);
    document.querySelectorAll("[data-novo]").forEach((control) => {
        control.addEventListener("click", () => abrirEditor(control.dataset.novo));
    });
    porId("cancelar-item").addEventListener("click", () => porId("editor").close());
    aoEnviar("editar-item", async (campos) => {
        const dados = { titulo: campos.get("titulo").trim(), descricao: campos.get("descricao").trim() };
        if (itemEditando) {
            const salvo = valor(await cliente.from(TABELAS.itens).update(dados)
                .eq("id", itemEditando.id).eq("versao", itemEditando.versao).select("id").maybeSingle());
            if (!salvo) { conflito(); return; }
        } else {
            valor(await cliente.from(TABELAS.itens).insert({ ...dados, reuniao_id: reuniao.id, tipo: tipoEditando }));
        }
        porId("editor").close();
        await carregarReuniao();
        status("Item salvo.");
    }, { alvo: "editor-status" });
    porId("excluir-item").addEventListener("click", (e) => {
        if (!itemEditando || !confirm(`Excluir ${itemEditando.titulo}?`)) return;
        void executar(async () => {
            const excluido = valor(await cliente.from(TABELAS.itens).delete()
                .eq("id", itemEditando.id).eq("versao", itemEditando.versao).select("id").maybeSingle());
            if (!excluido) { conflito(); return; }
            porId("editor").close();
            await carregarReuniao();
            status("Item excluído.");
        }, { control: e.currentTarget, alvo: "editor-status" });
    });
}

async function iniciar() {
    if (!supabaseUrl || !supabaseKey) {
        status("As reuniões compartilhadas serão abertas assim que o projeto Supabase for conectado.");
        return;
    }
    status("Carregando…");
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
    cliente = createClient(supabaseUrl, supabaseKey);
    ligarControles();
    cliente.auth.onAuthStateChange((_evento, sessao) => {
        // A consulta ao banco começa após o callback de autenticação.
        setTimeout(() => aplicarSessao(sessao).catch(() => status("Não foi possível carregar as reuniões. Recarregue a página para tentar de novo.", true)), 0);
    });
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reuniaoId ?? "")) {
        setInterval(sincronizar, 5000);
        document.addEventListener("visibilitychange", sincronizar);
    }
}

iniciar().catch(() => status("Não foi possível conectar ao serviço de reuniões. Tente novamente em instantes.", true));

