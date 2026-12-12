/* =====================================================================
   Kuidjers Lanches: loja (carrinho, conta, endereço, pagamento em trix)
   O saldo e o preço são conferidos no Supabase (kuidjers-trix.sql).
   ===================================================================== */
(function () {
  "use strict";

  var SUPABASE_URL = "https://jkxhqtvugpbxplsswuut.supabase.co";
  var SUPABASE_KEY = "sb_publishable_X008-K40SDB9uSb7h1eS3w_9uTc11yl"; // chave pública

  var sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

  var STATUS = {
    pago: "Pago", preparando: "Preparando", a_caminho: "Saiu para entrega",
    entregue: "Entregue", cancelado: "Cancelado (trix devolvidos)"
  };
  var CAMPOS = [
    // id, rótulo, obrigatório, largura, autocomplete
    ["nome", "Nome de quem recebe", true, 6, "name"],
    ["telefone", "Telefone / WhatsApp", true, 3, "tel"],
    ["cep", "CEP", true, 3, "postal-code"],
    ["rua", "Rua", true, 4, "address-line1"],
    ["numero", "Número", true, 2, "off"],
    ["complemento", "Complemento", false, 3, "address-line2"],
    ["bairro", "Bairro", true, 3, "off"],
    ["cidade", "Cidade", true, 4, "address-level2"],
    ["uf", "UF", true, 2, "address-level1"],
    ["referencia", "Ponto de referência", false, 6, "off"],
    ["observacao", "Observação sobre o pedido", false, 6, "off"]
  ];

  var usuario = null, saldo = null, admin = false;
  var produtos = {};          // id -> {nome, preco}
  var carrinho = ler("kj_carrinho") || {};
  var endereco = {};
  var vista = "", relogio = null;

  /* ---------- Utilidades ---------- */
  function $(id) { return document.getElementById(id); }
  function ler(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function trix(v) {
    return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " trix";
  }
  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function botao(texto, classe, acao) {
    var b = el("button", classe, texto);
    b.type = "button";
    if (acao) b.addEventListener("click", acao);
    return b;
  }
  function aviso(texto, tipo) { return el("p", "lj-aviso" + (tipo ? " " + tipo : ""), texto); }
  function mensagem(erro) {
    var m = (erro && erro.message) || String(erro);
    if (/Invalid login credentials/i.test(m)) return "E-mail ou senha incorretos.";
    if (/Email not confirmed/i.test(m)) return "Confirme seu e-mail antes de entrar (veja a caixa de entrada).";
    if (/already registered/i.test(m)) return "Esse e-mail já tem conta. Use Entrar.";
    if (/Failed to fetch|NetworkError/i.test(m)) return "Sem conexão. Verifique a internet e tente de novo.";
    if (/kj_.*(does not exist|not find)|Could not find the (function|table)/i.test(m))
      return "A loja ainda não foi configurada no Supabase (rode o kuidjers-trix.sql).";
    return m;
  }
  function total() {
    return Math.round(Object.keys(carrinho).reduce(function (s, id) {
      return s + (produtos[id] ? produtos[id].preco * carrinho[id] : 0);
    }, 0) * 100) / 100;
  }
  function quantos() {
    return Object.keys(carrinho).reduce(function (s, id) { return s + carrinho[id]; }, 0);
  }

  /* ---------- Carrinho ---------- */
  function mudarQtd(id, delta) {
    var q = Math.min(20, (carrinho[id] || 0) + delta);
    if (q <= 0) delete carrinho[id]; else carrinho[id] = q;
    guardar("kj_carrinho", carrinho);
    atualizarContadores();
  }
  function atualizarContadores() {
    var n = quantos();
    $("lj-contador").textContent = n;
    $("lj-barra").hidden = n === 0;
    $("lj-barra-texto").textContent = n + (n === 1 ? " item · " : " itens · ") + trix(total());
    document.body.classList.toggle("com-barra", n > 0);
  }

  /* ---------- Painel ---------- */
  function abrir(nome) {
    vista = nome;
    clearInterval(relogio);
    document.body.classList.remove("menu-aberto");
    document.body.classList.add("painel-aberto");
    desenhar();
    if (nome === "pedidos") relogio = setInterval(function () { if (vista === "pedidos") listarPedidos(); }, 15000);
    $("lj-fechar").focus();
  }
  function fechar() {
    vista = "";
    clearInterval(relogio);
    document.body.classList.remove("painel-aberto");
  }
  function titulo(t) { $("lj-titulo").textContent = t; }
  function corpo() { var c = $("lj-corpo"); c.textContent = ""; return c; }

  function desenhar() {
    ({ carrinho: verCarrinho, conta: verConta, entrega: verEntrega, revisar: verRevisar,
       pedidos: verPedidos, adm: verAdm })[vista]();
  }

  function verCarrinho() {
    titulo("Seu carrinho");
    var c = corpo(), ids = Object.keys(carrinho).filter(function (i) { return produtos[i]; });
    if (!ids.length) {
      c.append(aviso("Seu carrinho está vazio."), botao("Ver o cardápio", "lj-btn", fechar));
      return;
    }
    ids.forEach(function (id) {
      var linha = el("div", "lj-item"), info = el("div"), qtd = el("div", "lj-qtd");
      info.append(el("strong", "", produtos[id].nome), el("span", "", trix(produtos[id].preco * carrinho[id])));
      var menos = botao("−", "", function () { mudarQtd(id, -1); desenhar(); });
      var mais = botao("+", "", function () { mudarQtd(id, 1); desenhar(); });
      menos.setAttribute("aria-label", "Tirar um");
      mais.setAttribute("aria-label", "Colocar mais um");
      qtd.append(menos, el("b", "", carrinho[id]), mais);
      linha.append(info, qtd);
      c.append(linha);
    });
    c.append(linhaTotal("Total", total()),
      botao("Continuar", "lj-btn", function () { abrir(usuario ? "entrega" : "conta"); }));
  }

  function linhaTotal(rotulo, valor) {
    var d = el("div", "lj-total");
    d.append(el("span", "", rotulo), el("strong", "", trix(valor)));
    return d;
  }

  function campo(id, rotulo, tipo, auto) {
    var l = el("label", "lj-campo"), i = el("input");
    i.id = "lj-" + id; i.name = id; i.type = tipo || "text";
    if (auto) i.autocomplete = auto;
    l.append(el("span", "", rotulo), i);
    return l;
  }

  /* ---------- Conta ---------- */
  function verConta() {
    var c = corpo();
    if (usuario) {
      titulo("Sua conta");
      c.append(el("p", "", usuario.email),
        linhaTotal("Seu saldo", saldo || 0),
        botao("Meus pedidos", "lj-btn", function () { abrir("pedidos"); }),
        botao("Sair da conta", "lj-btn claro", function () {
          sb.auth.signOut({ scope: "local" });
        }));
      return;
    }
    titulo("Entrar ou criar conta");
    var f = el("form", "lj-form"), erro = el("div");
    f.append(campo("email", "E-mail", "email", "email"), campo("senha", "Senha (mínimo 6)", "password", "current-password"));
    var entrar = el("button", "lj-btn", "Entrar"); entrar.type = "submit";
    var criar = botao("Criar conta nova", "lj-btn claro", function () { autenticar(true); });
    f.append(erro, entrar, criar);
    f.addEventListener("submit", function (e) { e.preventDefault(); autenticar(false); });
    c.append(aviso("Já tem conta no Trollgianismo? Use o mesmo e-mail e senha."), f);

    function autenticar(novo) {
      var dados = { email: $("lj-email").value.trim(), password: $("lj-senha").value };
      erro.textContent = "";
      if (!sb) return erro.append(aviso("Não foi possível conectar. Recarregue a página.", "erro"));
      if (!dados.email || dados.password.length < 6)
        return erro.append(aviso("Preencha o e-mail e uma senha com 6 caracteres ou mais.", "erro"));
      entrar.disabled = criar.disabled = true;
      if (novo) dados.options = { emailRedirectTo: location.href.split("#")[0] };
      (novo ? sb.auth.signUp(dados) : sb.auth.signInWithPassword(dados)).then(function (r) {
        entrar.disabled = criar.disabled = false;
        if (r.error) return erro.append(aviso(mensagem(r.error), "erro"));
        if (!r.data.session) return erro.append(aviso("Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre."));
        carregarConta(r.data.session.user).then(function () {
          abrir(quantos() ? "entrega" : "conta");
        });
      }).catch(function (e) {
        entrar.disabled = criar.disabled = false;
        erro.append(aviso(mensagem(e), "erro"));
      });
    }
  }

  function carregarConta(u) {
    usuario = u; saldo = null; admin = false;
    $("lj-menu-adm").hidden = true;
    mostrarSaldo();
    if (!u) return Promise.resolve();
    return Promise.all([sb.rpc("kj_meu_saldo"), sb.rpc("kj_eh_admin")]).then(function (r) {
      if (!r[0].error) saldo = Number(r[0].data);
      admin = r[1].data === true;
      $("lj-menu-adm").hidden = !admin;
      mostrarSaldo();
    });
  }
  function mostrarSaldo() {
    $("lj-conta").textContent = usuario ? (saldo === null ? "Conta" : trix(saldo)) : "Entrar";
  }

  /* ---------- Entrega ---------- */
  function verEntrega() {
    titulo("Onde entregar");
    var c = corpo(), f = el("form", "lj-form lj-grade"), estado = el("div", "c6");
    CAMPOS.forEach(function (d) {
      var l = campo(d[0], d[1] + (d[2] ? "" : " (opcional)"), d[0] === "telefone" ? "tel" : "text", d[4]);
      l.classList.add("c" + d[3]);
      var i = l.querySelector("input");
      i.value = endereco[d[0]] || "";
      i.required = d[2];
      i.maxLength = d[0] === "uf" ? 2 : 200;
      if (d[0] === "cep") { i.inputMode = "numeric"; i.pattern = "\\d{5}-?\\d{3}"; i.title = "8 números"; }
      if (d[0] === "telefone") { i.pattern = "[0-9()+\\-\\s]{8,20}"; i.title = "Telefone com DDD"; }
      i.addEventListener("input", function () { endereco[d[0]] = i.value; });
      if (d[0] === "cep") i.addEventListener("change", function () { buscarCep(i.value, estado); });
      f.append(l);
    });
    var ok = el("button", "lj-btn c6", "Revisar pedido"); ok.type = "submit";
    f.append(estado, ok);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var falta = null;
      CAMPOS.forEach(function (d) {
        endereco[d[0]] = $("lj-" + d[0]).value.trim();
        if (d[2] && !endereco[d[0]] && !falta) falta = d;
      });
      if (falta) { estado.textContent = ""; estado.append(aviso("Preencha: " + falta[1], "erro")); return; }
      endereco.uf = endereco.uf.toUpperCase();
      abrir("revisar");
    });
    c.append(f);

    // preenche com o endereço do último pedido
    if (!endereco.rua && usuario) {
      sb.from("kj_pedidos").select("endereco").eq("user_id", usuario.id)
        .order("id", { ascending: false }).limit(1).then(function (r) {
          if (!r.data || !r.data[0] || vista !== "entrega") return;
          CAMPOS.forEach(function (d) {
            var i = $("lj-" + d[0]);
            if (i && !i.value && d[0] !== "observacao") i.value = endereco[d[0]] = r.data[0].endereco[d[0]] || "";
          });
        });
    }
  }

  function buscarCep(valor, estado) {
    var cep = valor.replace(/\D/g, "");
    estado.textContent = "";
    if (cep.length !== 8) return;
    fetch("https://viacep.com.br/ws/" + cep + "/json/").then(function (r) { return r.json(); }).then(function (d) {
      if (d.erro) return estado.append(aviso("CEP não encontrado. Preencha o endereço à mão.", "erro"));
      var mapa = { rua: d.logradouro, bairro: d.bairro, cidade: d.localidade, uf: d.uf };
      Object.keys(mapa).forEach(function (k) {
        var i = $("lj-" + k);
        if (i && mapa[k]) i.value = endereco[k] = mapa[k];
      });
    }).catch(function () {}); // sem o ViaCEP a pessoa preenche à mão
  }

  function textoEndereco(e) {
    return [e.nome + " · " + e.telefone,
      e.rua + ", " + e.numero + (e.complemento ? " (" + e.complemento + ")" : ""),
      e.bairro + " · " + e.cidade + "/" + e.uf + " · CEP " + e.cep,
      e.referencia ? "Referência: " + e.referencia : "",
      e.observacao ? "Observação: " + e.observacao : ""].filter(Boolean).join("\n");
  }

  /* ---------- Revisar e pagar ---------- */
  function verRevisar() {
    titulo("Confirmar pagamento");
    var c = corpo(), estado = el("div"), t = total(), falta = t - (saldo || 0);
    Object.keys(carrinho).forEach(function (id) {
      if (produtos[id]) c.append(el("p", "", carrinho[id] + "x " + produtos[id].nome));
    });
    c.append(el("p", "lj-endereco", textoEndereco(endereco)),
      botao("Mudar endereço", "lj-btn claro", function () { abrir("entrega"); }),
      linhaTotal("Total", t), linhaTotal("Seu saldo", saldo || 0));
    var pagar = botao("Pagar " + trix(t), "lj-btn", function () { pagarAgora(t, pagar, estado); });
    if (saldo === null) {
      pagar.disabled = true;
      estado.append(aviso("Não consegui ler seu saldo. Recarregue a página.", "erro"));
    } else if (falta > 0.004) {
      pagar.disabled = true;
      estado.append(aviso("Saldo insuficiente: faltam " + trix(falta) + ". Peça trix ao administrador.", "erro"));
    } else {
      estado.append(aviso("Depois do pagamento você terá " + trix(saldo - t) + "."));
    }
    c.append(estado, pagar);
  }

  function chaveDoPedido() {
    // a mesma compra usa a mesma chave: se a internet cair, não cobra duas vezes
    var assinatura = usuario.id + JSON.stringify(carrinho), p = ler("kj_pendente");
    if (!p || p.assinatura !== assinatura) {
      p = { assinatura: assinatura, chave: crypto.randomUUID() };
      guardar("kj_pendente", p);
    }
    return p.chave;
  }

  function pagarAgora(t, btn, estado) {
    var chave = chaveDoPedido();
    var itens = Object.keys(carrinho).filter(function (i) { return produtos[i]; })
      .map(function (i) { return { id: i, qtd: carrinho[i] }; });
    btn.disabled = true; btn.textContent = "Processando pagamento...";
    estado.textContent = "";

    sb.rpc("kj_comprar", { p_chave: chave, p_itens: itens, p_endereco: endereco, p_total_visto: t })
      .then(function (r) {
        if (r.error) throw r.error;
        var d = r.data;
        if (d.ok) return sucesso(d.pedido, Number(d.saldo));
        if (d.erro === "saldo") { saldo = Number(d.saldo); mostrarSaldo(); return desenhar(); }
        return carregarProdutos().then(function () {
          desenhar();
          $("lj-corpo").prepend(aviso("Os preços mudaram. Confira o novo total antes de pagar.", "erro"));
        });
      })
      .catch(function (erro) {
        // a resposta pode ter se perdido: confere no banco se o pedido foi pago
        return sb.from("kj_pedidos").select("*").eq("chave", chave).eq("user_id", usuario.id).then(function (r) {
          if (r.data && r.data[0]) return carregarConta(usuario).then(function () { sucesso(r.data[0], saldo); });
          falhou(erro);
        }, function () { falhou(erro); });
      });

    function falhou(erro) {
      btn.disabled = false; btn.textContent = "Tentar pagar de novo";
      estado.textContent = "";
      estado.append(aviso(mensagem(erro), "erro"));
    }
  }

  function sucesso(pedido, novoSaldo) {
    saldo = novoSaldo; mostrarSaldo();
    carrinho = {}; guardar("kj_carrinho", carrinho); guardar("kj_pendente", null);
    atualizarContadores();
    vista = "recibo";
    document.body.classList.add("painel-aberto");
    titulo("Pagamento aprovado");
    var c = corpo(), selo = el("div", "lj-ok");
    selo.append(el("strong", "", "Pedido #" + pedido.id + " pago"), el("span", "", trix(pedido.total)));
    c.append(selo, el("p", "lj-endereco", textoEndereco(pedido.endereco)),
      linhaTotal("Saldo restante", saldo),
      botao("Acompanhar pedido", "lj-btn", function () { abrir("pedidos"); }));
  }

  /* ---------- Meus pedidos ---------- */
  function cartaoPedido(p) {
    var d = el("article", "lj-pedido"), topo = el("div", "lj-pedido-topo");
    topo.append(el("strong", "", "Pedido #" + p.id), el("span", "lj-status " + p.status, STATUS[p.status] || p.status));
    d.append(topo,
      el("small", "", new Date(p.criado_em).toLocaleString("pt-BR")),
      el("p", "", p.itens.map(function (i) { return i.qtd + "x " + i.nome; }).join(", ")),
      el("p", "", "Total: " + trix(p.total)));
    return d;
  }

  function verPedidos() {
    titulo("Meus pedidos");
    var c = corpo();
    if (!usuario) {
      c.append(aviso("Entre na sua conta para ver seus pedidos."), botao("Entrar", "lj-btn", function () { abrir("conta"); }));
      return;
    }
    c.append(aviso("Carregando..."));
    listarPedidos();
  }

  function listarPedidos() {
    if (!usuario) return;
    sb.from("kj_pedidos").select("*").eq("user_id", usuario.id).order("id", { ascending: false }).limit(30).then(function (r) {
      if (vista !== "pedidos") return;
      var c = corpo();
      if (r.error) return c.append(aviso(mensagem(r.error), "erro"));
      if (!r.data.length) return c.append(aviso("Você ainda não fez nenhum pedido."));
      r.data.forEach(function (p) { c.append(cartaoPedido(p)); });
      carregarConta(usuario); // um cancelamento devolve trix
    });
  }

  /* ---------- Painel ADM ---------- */
  function verAdm() {
    titulo("Painel ADM");
    var c = corpo();
    if (!admin) return c.append(aviso("Somente o administrador."));
    var f = el("form", "lj-form"), estado = el("div"), lista = el("div");
    var envia = el("button", "lj-btn", "Enviar trix"); envia.type = "submit";
    var valor = campo("adm-valor", "Quantidade (negativo tira)", "number");
    valor.querySelector("input").step = "0.01";
    f.append(campo("adm-email", "E-mail da conta", "email"), valor, estado, envia);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = $("lj-adm-email").value.trim(), v = Number($("lj-adm-valor").value);
      estado.textContent = "";
      if (!email || !v) return estado.append(aviso("Preencha o e-mail e a quantidade.", "erro"));
      envia.disabled = true;
      sb.rpc("kj_dar_trix", { p_email: email, p_valor: v }).then(function (r) {
        envia.disabled = false;
        if (r.error) return estado.append(aviso(mensagem(r.error), "erro"));
        estado.append(aviso("Feito. Novo saldo dessa conta: " + trix(r.data)));
        $("lj-adm-valor").value = "";
        carregarConta(usuario);
      });
    });
    c.append(el("h3", "", "Dar trix"), f, el("h3", "", "Pedidos recebidos"),
      botao("Atualizar lista", "lj-btn claro", listar), lista);
    listar();

    function listar() {
      sb.from("kj_pedidos").select("*").order("id", { ascending: false }).limit(50).then(function (r) {
        lista.textContent = "";
        if (r.error) return lista.append(aviso(mensagem(r.error), "erro"));
        if (!r.data.length) return lista.append(aviso("Nenhum pedido ainda."));
        r.data.forEach(function (p) {
          var d = cartaoPedido(p);
          d.append(el("p", "lj-endereco", textoEndereco(p.endereco)));
          if (p.status !== "entregue" && p.status !== "cancelado") {
            var s = el("select");
            s.setAttribute("aria-label", "Mudar status do pedido " + p.id);
            Object.keys(STATUS).forEach(function (k) {
              var o = el("option", "", k === "cancelado" ? "Cancelar e devolver trix" : STATUS[k]);
              o.value = k; o.selected = k === p.status; s.append(o);
            });
            s.addEventListener("change", function () {
              if (s.value === "cancelado" && !confirm("Cancelar o pedido #" + p.id + " e devolver os trix?")) {
                s.value = p.status; return;
              }
              sb.rpc("kj_mudar_status", { p_pedido: p.id, p_status: s.value }).then(function (r) {
                if (r.error) alert(mensagem(r.error));
                listar(); carregarConta(usuario);
              });
            });
            d.append(s);
          }
          lista.append(d);
        });
      });
    }
  }

  /* ---------- Início ---------- */
  function carregarProdutos() {
    if (!sb) return Promise.resolve();
    return sb.from("kj_produtos").select("*").then(function (r) {
      if (r.error || !r.data) return;
      r.data.forEach(function (p) {
        var linha = document.querySelector('tr[data-id="' + p.id + '"]');
        if (!linha) return;
        produtos[p.id] = { nome: p.nome, preco: Number(p.preco) };
        linha.querySelector(".preco").textContent = trix(p.preco);
        var b = linha.querySelector(".lj-comprar");
        b.disabled = !p.ativo;
        b.textContent = p.ativo ? "Comprar" : "Esgotado";
        if (!p.ativo) { delete produtos[p.id]; delete carrinho[p.id]; }
      });
      atualizarContadores();
    });
  }

  // enquanto o Supabase não responde, usa os preços que estão escritos na página
  document.querySelectorAll("tr[data-id]").forEach(function (linha) {
    var id = linha.dataset.id;
    produtos[id] = {
      nome: linha.querySelector(".item-nome").textContent,
      preco: Number(linha.querySelector(".preco").textContent.replace(/[^\d,]/g, "").replace(",", "."))
    };
    var b = linha.querySelector(".lj-comprar");
    b.addEventListener("click", function () {
      mudarQtd(id, 1);
      b.textContent = "Adicionado";
      setTimeout(function () { b.textContent = "Comprar"; }, 900);
    });
  });
  Object.keys(carrinho).forEach(function (id) { if (!produtos[id]) delete carrinho[id]; });

  $("lj-abrir").addEventListener("click", function () { abrir("carrinho"); });
  $("lj-barra").addEventListener("click", function () { abrir("carrinho"); });
  $("lj-conta").addEventListener("click", function () { abrir("conta"); });
  $("lj-menu-pedidos").addEventListener("click", function () { abrir("pedidos"); });
  $("lj-menu-adm").addEventListener("click", function () { abrir("adm"); });
  $("lj-fechar").addEventListener("click", fechar);
  $("lj-fundo").addEventListener("click", fechar);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") fechar(); });

  atualizarContadores();
  carregarProdutos();
  if (sb) {
    sb.auth.getSession().then(function (r) {
      return carregarConta(r.data.session ? r.data.session.user : null);
    });
    sb.auth.onAuthStateChange(function (evento) {
      if (evento === "SIGNED_OUT") { endereco = {}; carregarConta(null); fechar(); }
    });
  }
})();
