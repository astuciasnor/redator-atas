import { supabaseUrl, supabaseKey } from "./reunioes-config.js";

export const INSTANCIAS = {
    conselho: "Conselho Deliberativo da Faculdade de Engenharia de Pesca",
    nde: "Núcleo Docente Estruturante da Faculdade de Engenharia de Pesca",
};

const ITENS = "redator_reuniao_itens";
const RASCUNHOS = "redator_reuniao_rascunhos";

function conferir(resposta) {
    if (resposta.error) {
        throw Object.assign(new Error(resposta.error.message), { status: resposta.status, code: resposta.error.code });
    }
    return resposta.data;
}

function compararTema(valor) {
    return String(valor ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

export function sessaoCorresponde(sessao, reuniao, itens) {
    if (!sessao?.meta?.data || sessao.meta.data !== reuniao.data) return false;
    if (compararTema(sessao.meta.titulo) !== compararTema(INSTANCIAS[reuniao.instancia])) return false;
    if (reuniao.hora && sessao.meta.horaIni !== reuniao.hora.slice(0, 5)) return false;
    const titulos = new Set(itens.map(({ titulo }) => compararTema(titulo)));
    return [...(sessao.pautas ?? []), ...(sessao.informes ?? [])].some(({ title }) => titulos.has(compararTema(title)));
}

export function juntarPauta(itens, registros, sessaoAnterior) {
    const anteriores = [
        ...(sessaoAnterior?.pautas ?? []).map((item) => ({ ...item, tipo: "pauta" })),
        ...(sessaoAnterior?.informes ?? []).map((item) => ({ ...item, tipo: "informe" })),
    ];
    const usados = new Set();

    const pauta = itens.map((item) => {
        const candidatos = anteriores.filter((anterior) => !usados.has(anterior) && anterior.tipo === item.tipo && (
            anterior.id === item.id ||
            compararTema(anterior.title) === compararTema(item.titulo) ||
            compararTema(anterior.title).startsWith(compararTema(item.titulo) + " (")
        ));
        const anterior = candidatos.length === 1 ? candidatos[0] : null;
        if (anterior) usados.add(anterior);
        return { ...item, id: item.id, title: item.titulo, text: registros[item.id]?.text ?? anterior?.text ?? "" };
    });

    // Notas sem correspondência ficam disponíveis no registro local, com o título original.
    for (const [indice, anterior] of anteriores.entries()) {
        if (usados.has(anterior) || !anterior.text) continue;
        const chave = `sessao-anterior-${anterior.tipo}-${indice}`;
        registros[chave] = { title: anterior.title, text: anterior.text };
    }

    return {
        pautas: pauta.filter((item) => item.tipo === "pauta"),
        informes: pauta.filter((item) => item.tipo === "informe"),
    };
}

export async function conectarRedator(reuniaoId) {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm");
    const cliente = createClient(supabaseUrl, supabaseKey);
    const { session } = conferir(await cliente.auth.getSession());
    const usuario = session?.user;
    if (!usuario) throw new Error("Entre pelo link da pauta compartilhada para redigir a reunião.");

    const reuniao = conferir(await cliente.from("redator_reunioes")
        .select("id,instancia,titulo,data,hora,local_reuniao,criada_por").eq("id", reuniaoId).maybeSingle());
    if (!reuniao) throw new Error("Esta reunião não está disponível para sua conta.");

    if (reuniao.criada_por !== usuario.id) {
        const acesso = conferir(await cliente.from("redator_reuniao_acessos").select("papel")
            .eq("reuniao_id", reuniaoId).eq("email", usuario.email.toLowerCase()).maybeSingle());
        if (acesso?.papel !== "edicao") throw new Error("A redação da reunião exige permissão de edição.");
    }

    async function listar() {
        return conferir(await cliente.from(ITENS).select("id,tipo,titulo,descricao,versao")
            .eq("reuniao_id", reuniaoId).order("criado_em").order("id"));
    }

    async function salvar(dados, original) {
        if (!original) {
            conferir(await cliente.from(ITENS).insert({ ...dados, reuniao_id: reuniaoId }));
            return true;
        }
        return Boolean(conferir(await cliente.from(ITENS).update(dados).eq("reuniao_id", reuniaoId)
            .eq("id", original.id).eq("versao", original.versao).select("id").maybeSingle()));
    }

    async function excluir(original) {
        return Boolean(conferir(await cliente.from(ITENS).delete().eq("reuniao_id", reuniaoId)
            .eq("id", original.id).eq("versao", original.versao).select("id").maybeSingle()));
    }

    const rascunho = {
        async carregar() {
            return conferir(await cliente.from(RASCUNHOS).select("dados,versao")
                .eq("reuniao_id", reuniaoId).eq("usuario_id", usuario.id).maybeSingle());
        },
        async salvar(dados, versao) {
            if (versao === null) {
                const resposta = await cliente.from(RASCUNHOS).insert({ reuniao_id: reuniaoId, dados }).select("versao").single();
                if (resposta.error?.code === "23505") return null;
                return conferir(resposta);
            }
            return conferir(await cliente.from(RASCUNHOS).update({ dados })
                .eq("reuniao_id", reuniaoId).eq("usuario_id", usuario.id).eq("versao", versao)
                .select("versao").maybeSingle());
        },
    };

    return { reuniao, usuarioId: usuario.id, listar, salvar, excluir, rascunho };
}

