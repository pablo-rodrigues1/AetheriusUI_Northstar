// Template Northstar: menu SWF mínimo (ActionScript 2, Scaleform do Skyrim), quadro 1.
// Segue docs/DESIGN.md: painel quase preto com filete de 1 px, cantos retos, sem caixas em volta de
// textos, Sovngarde via $EverywhereFont (fontconfig), destaque em branco, losango de grau.
// A bridge (SKSE) chama _root.SetData / _root.SetFeedback / _root.MoveSelection / _root.Confirm.
// O menu só exibe dados do servidor e envia intenções por mod event; quem decide é o servidor.
stop();

var NS_SURFACE = 0x181818;
var NS_TEXT = 0xDEDEDE;
var NS_MUTED = 0xA5A5A5;
var NS_FAINT = 0x6E6E6E;
var NS_STRONG = 0xFFFFFF;
var NS_DANGER = 0xC4544A;
var NS_W = 760;
var NS_H = 420;
var NS_ROW_H = 34;

var nsItems = [];
var nsSelected = 0;
var nsBusy = false;

function nsFormat(size, color, spacing) {
	var fmt = new TextFormat("$EverywhereFont", size, color);
	fmt.letterSpacing = spacing;
	return fmt;
}

function nsText(parent, name, depth, x, y, w, h, fmt) {
	parent.createTextField(name, depth, x, y, w, h);
	var tf = parent[name];
	tf.embedFonts = true;
	tf.selectable = false;
	tf.wordWrap = true;
	tf.multiline = true;
	tf.setNewTextFormat(fmt);
	return tf;
}

function nsRule(mc, x1, y1, x2, y2) {
	mc.lineStyle(1, 0xFFFFFF, 16);
	mc.moveTo(x1, y1);
	mc.lineTo(x2, y2);
}

function nsDiamond(mc, cx, cy, r) {
	mc.lineStyle(1, 0xFFFFFF, 32);
	mc.beginFill(0x000000, 60);
	mc.moveTo(cx, cy - r);
	mc.lineTo(cx + r, cy);
	mc.lineTo(cx, cy + r);
	mc.lineTo(cx - r, cy);
	mc.lineTo(cx, cy - r);
	mc.endFill();
}

// Painel centralizado no palco de 1280x720: única superfície, filete de 1 px, cantos retos.
var panel = this.createEmptyMovieClip("panel", 10);
panel._x = Math.round((1280 - NS_W) / 2);
panel._y = Math.round((720 - NS_H) / 2);
panel.lineStyle(1, 0xFFFFFF, 16);
panel.beginFill(NS_SURFACE, 94);
panel.moveTo(0, 0);
panel.lineTo(NS_W, 0);
panel.lineTo(NS_W, NS_H);
panel.lineTo(0, NS_H);
panel.lineTo(0, 0);
panel.endFill();

var kicker = nsText(panel, "kicker", 20, 28, 22, 400, 18, nsFormat(11, NS_FAINT, 2.5));
var title = nsText(panel, "title", 21, 28, 40, 520, 34, nsFormat(24, NS_TEXT, 1.5));
var rankText = nsText(panel, "rankText", 22, NS_W - 92, 52, 32, 26, nsFormat(18, NS_STRONG, 0));
rankText.autoSize = "center";
var deco = panel.createEmptyMovieClip("deco", 5);
nsRule(deco, 28, 86, NS_W - 28, 86);
nsDiamond(deco, NS_W - 76, 64, 22);

var listTitle = nsText(panel, "listTitle", 23, 28, 100, 300, 18, nsFormat(12, NS_MUTED, 2.5));
listTitle.text = "RECEITAS";
var rows = panel.createEmptyMovieClip("rows", 30);
rows._x = 28;
rows._y = 126;

var feedback = nsText(panel, "feedback", 24, 28, NS_H - 52, NS_W - 56, 36, nsFormat(13, NS_TEXT, 0.5));
var hint = nsText(panel, "hint", 25, 28, NS_H - 26, NS_W - 56, 18, nsFormat(11, NS_FAINT, 1));
hint.text = "Enter Confirmar   Esc Voltar";

function nsDrawRows() {
	for (var i = 0; i < nsItems.length; i++) {
		var row = rows["row" + i];
		var on = i == nsSelected;
		row.bg.clear();
		if (on) {
			// Seleção do Norden: fundo um pouco mais claro e moldura de 1 px mais forte.
			row.bg.lineStyle(1, 0xFFFFFF, 32);
			row.bg.beginFill(0xFFFFFF, 7);
			row.bg.moveTo(0, 0);
			row.bg.lineTo(NS_W - 56, 0);
			row.bg.lineTo(NS_W - 56, NS_ROW_H);
			row.bg.lineTo(0, NS_ROW_H);
			row.bg.lineTo(0, 0);
			row.bg.endFill();
		}
		row.label.textColor = on ? NS_STRONG : NS_MUTED;
		row.detail.textColor = on ? NS_MUTED : NS_FAINT;
	}
}

// Chamado pela bridge: SetData("FERREIRO", "Bancada de Criação", "I", "id|Nome|Detalhe;id|Nome|Detalhe")
function SetData(kickerText, titleText, numeral, itemsText) {
	kicker.text = kickerText.toUpperCase();
	title.text = titleText;
	rankText.text = numeral;
	for (var old = 0; old < nsItems.length; old++) rows["row" + old].removeMovieClip();
	nsItems = [];
	var parts = itemsText.length ? itemsText.split(";") : [];
	for (var i = 0; i < parts.length; i++) {
		var fields = parts[i].split("|");
		nsItems.push({id: fields[0], name: fields[1], detail: fields[2]});
		var row = rows.createEmptyMovieClip("row" + i, 100 + i);
		row._y = i * (NS_ROW_H + 2);
		row.createEmptyMovieClip("bg", 1);
		var label = nsText(row, "label", 2, 12, 7, 420, 22, nsFormat(15, NS_MUTED, 0.5));
		label.text = fields[1];
		var detail = nsText(row, "detail", 3, NS_W - 56 - 212, 9, 200, 20, nsFormat(12, NS_FAINT, 1));
		detail.autoSize = "right";
		detail.text = fields[2];
		row.index = i;
		row.onRollOver = function() { nsSelected = this.index; nsDrawRows(); };
		row.onRelease = function() { nsSelected = this.index; nsDrawRows(); Confirm(); };
	}
	nsSelected = 0;
	if (!nsItems.length) feedback.text = "Nenhuma receita disponível.";
	nsDrawRows();
}

// Chamado pela bridge com o texto que o servidor mandou (pt-BR). isError pinta de vermelho.
function SetFeedback(text, isError) {
	nsBusy = false;
	feedback.textColor = isError ? NS_DANGER : NS_TEXT;
	feedback.text = text;
}

// Teclado e controle: a bridge traduz as teclas e chama estas funções.
function MoveSelection(delta) {
	if (!nsItems.length) return;
	nsSelected = (nsSelected + delta + nsItems.length) % nsItems.length;
	nsDrawRows();
}

function Confirm() {
	if (nsBusy || !nsItems.length) return;
	nsBusy = true;
	feedback.textColor = NS_MUTED;
	feedback.text = "Enviando…";
	// Intenção para a bridge; o resultado volta por SetFeedback depois da resposta do servidor.
	skse.SendModEvent("NorthstarExemplo_Confirm", nsItems[nsSelected].id, 0);
}

kicker.text = "CARREGANDO";
title.text = "Consultando o servidor…";
