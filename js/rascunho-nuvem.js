const dadosSemControle = ({ syncRascunho, ...dados }) => dados;

const SITUACOES = {
    ativar: "Seu rascunho já está neste navegador. Salve uma cópia privada no Supabase para continuar em outros computadores.",
    pronto: "Rascunho privado no Supabase. A cópia local pode ser exportada em JSON.",
    salvo: "Rascunho privado salvo no Supabase.",
    pendente: "Rascunho guardado neste navegador. Sincronizando com o Supabase…",
    offline: "Rascunho guardado neste navegador. A conexão será tentada novamente.",
    conflito: "Há duas versões deste rascunho. Escolha qual usar para continuar.",
};

export async function prepararRascunho({ storage, chave, servidor, avisar }) {
    let local = JSON.parse(storage.getItem(chave));
    let remoto;
    let conflito = false;
    let enviando = false;
    let timer;
    const chaveAnterior = `${chave}:recuperacao`;
    const controle = () => local?.syncRascunho;
    const gravar = (dados, syncRascunho) => {
        const atual = { ...dados, syncRascunho };
        storage.setItem(chave, JSON.stringify(atual));
        local = atual;
    };
    const informar = (situacao) => avisar(situacao, SITUACOES[situacao], Boolean(storage.getItem(chaveAnterior)));
    const carregarNoLocal = ({ dados, versao }) => gravar(dados, { versao, ativado: true, pendente: false });
    const agendar = (tempo = 800) => {
        clearTimeout(timer);
        timer = setTimeout(() => void enviar(), tempo);
    };

    try {
        remoto = await servidor.carregar();
    } catch {
        remoto = undefined;
    }

    if (remoto) {
        const sync = controle();
        if (!local || (sync?.ativado && !sync.pendente)) carregarNoLocal(remoto);
        else if (!sync?.ativado || sync.versao !== remoto.versao) conflito = true;
    }

    const inicial = controle() ?? { versao: null, ativado: !local, pendente: false };
    if (local && !controle()) gravar(dadosSemControle(local), inicial);

    async function enviar() {
        const sync = controle();
        if (enviando || conflito || !sync?.ativado || !sync.pendente) return;
        enviando = true;
        const enviado = local;
        try {
            const salvo = await servidor.salvar(dadosSemControle(enviado), sync.versao);
            if (!salvo) {
                conflito = true;
                informar("conflito");
                return;
            }
            const pendente = local !== enviado;
            gravar(dadosSemControle(local), { versao: salvo.versao, ativado: true, pendente });
            informar(pendente ? "pendente" : "salvo");
            if (pendente) agendar();
        } catch {
            informar("offline");
            agendar(12000);
        } finally {
            enviando = false;
        }
    }

    function salvar(dados, alterado = true) {
        const sync = controle() ?? inicial;
        const pendente = sync.pendente || (alterado && sync.ativado);
        gravar(dados, { ...sync, pendente });
        if (pendente && !conflito) {
            informar("pendente");
            agendar();
        }
    }

    function ativar() {
        if (!local || conflito) return;
        gravar(dadosSemControle(local), { ...controle(), ativado: true, pendente: true });
        informar("pendente");
        agendar(0);
    }

    async function resolver(usarServidor) {
        if (enviando || !conflito) return false;
        enviando = true;
        try {
            remoto = await servidor.carregar();
            if (usarServidor) {
                if (!remoto) return false;
                storage.setItem(chaveAnterior, JSON.stringify(dadosSemControle(local)));
                carregarNoLocal(remoto);
                conflito = false;
                informar("salvo");
                return true;
            }
            if (remoto) storage.setItem(chaveAnterior, JSON.stringify(remoto.dados));
            // A próxima gravação ainda deve corresponder à revisão recém-consultada.
            gravar(dadosSemControle(local), { versao: remoto?.versao ?? null, ativado: true, pendente: true });
            conflito = false;
            informar("pendente");
            agendar(0);
            return true;
        } finally {
            enviando = false;
        }
    }

    informar(conflito ? "conflito" : !inicial.ativado ? "ativar" : remoto === undefined ? "offline" : inicial.pendente ? "pendente" : "pronto");
    if (controle()?.pendente && !conflito) agendar();
    return { salvar, ativar, resolver, enviar, chaveAnterior };
}

