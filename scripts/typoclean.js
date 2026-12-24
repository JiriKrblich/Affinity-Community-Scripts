// TypoClean 2.0.0 – typographic cleanup for Slovak, Czech and English text
'use strict';
const { CompoundCommandBuilder, DocumentCommand } = require('/commands.js');
const { Document } = require('/document.js');
const { Selection, TextSelection } = require('/selections.js');
const { StoryDelta, SuperSubType } = require('/storydelta.js');
const { Dialog, DialogResult } = require('/dialog.js');
const { NodeChildType } = require('affinity:dom');

// §A = všetky druhy medzier, §B = bez pevnej medzery, §C = bez medzery „~."
const CLS = {
  A: '[~m~>~f~|~S~s~<~/~.~3~4~% ]',
  B: '[~m~>~f~|~s~<~/~.~3~4~% ]',
  C: '[~m~>~f~|~S~s~<~/~3~4~% ]'
};
const RULES = {
 prep:[
  ["(\\<[szkvaiouSZKVAIOU])[ ]","$1~S"],
  ["(\\<[иаовскяИАОВСКЯ])[ ]","$1~S"],
 ],
 dash:[
  ["(\\d)[ ~S]+[-‐‑−]{1,2}[ ~S]+(\\d)","$1–$2"],
  ["[ ~S]+[-‐‑−]{1,2}[ ~S]+","~S– "],
 ],
 hyph:[
  ["([\\l\\u])-([\\l\\u])","$1~-~~$2"],
 ],
 stdsp:[
  ["[~m~>~f~|~S~s~<~/~.~3~4~%]"," "],
 ],
 spaces:[
  ["(§A){2,}","$1"],
  ["§A\\t","\t"],
  ["\\t§A","\t"],
  ["([ ~S~<~.\\t]){2,}","$1"],
  ["^§A+(.)","$1"],
  ["(.)[~m~>~f~|~S~s~<~/~.~3~4~% \\t]+$","$1"],
  [" {2,}"," "],
 ],
 tabs:[
  ["§A\\t","\t"],
  ["\\t§A","\t"],
  ["([\\t]{2,})","\t"],
  ["(.)[\\t]+$","$1"],
  ["^[\\t]+(.)","$1"],
 ],
 quotes:[
  ["\"([\\l\\u]|\\d)","„$1"],
  ["([\\l\\u]|\\d|[\\.,\\!\\?:;])\"","$1“"],
  ["~'([\\l\\u]|\\d)","‚$1"],
  ["([\\l\\u]|\\d|[\\.,\\!\\?:;])~'","$1‘"],
 ],
 general:[
  ["§A+([\\.;,\\!\\?~e])","$1"],
  ["(:)(~e)","$1~S$2"],
  ["[~m~>~f~|~S~s~/~.~3~4~% ]:[~m~>~f~|~S~s~/~.~3~4~% ]([\"'])",": $1"],
  ["[~m~>~f~|~S~s~/~.~3~4~% ]:$",":"],
  ["(\\u)\\.[~m~>~f~|~S~s~/~.~3~4~% ]:","$1.:"],
  ["([\\l\\)\\]\\}]),([\\l\\u])","$1, $2"],
  ["(\\.{3})|(~e{2,})|(~e\\.)","~e"],
  ["\\.{2,}","."],
  [",{2,}",","],
  [",\\.","."],
  ["([;:~6~e]){2,}","$1"],
  ["[\\.,;:]~e","~e"],
  ["(\\!\\!\\!)[\\!\\?]+","$1"],
  ["(\\?\\?\\?)[\\!\\?]+","$1"],
  ["\\>\\?\\?(?!\\?)","?"],
  ["\\>\\!\\!(?!\\!)","!"],
  ["(\\!\\?)\\!","$1"],
  ["(\\?\\!)\\?","$1"],
  ["([\\!\\?])~e","$1"],
  ["([\\(\\{\\[])§A+","$1"],
  ["§A+([\\)\\]\\}])","$1"],
  ["~6[~m~>~f~|~S~<~/~.~3~4~% ]*(\\d)","~6~s$1"],
  ["(\\d),[-\\-~_~-~~]","$1,~="],
  ["([\\w])§C*&§C*([\\w])","$1~.&~.$2"],
  ["[-\\-~_~-~~~=](li|že)","-$1"],
  ["(\\d)[-\\-~_~-~~~=]?[tT][iI]§A(.)","$1$2"],
  ["(\\d)[-\\-~_~-~~~=]*(tisíc|milion)","$1~S$2"],
  ["(\\d)[-\\-~_~-~~~=]?[kK][rR][áÁ][tT]\\>","$1×"],
  ["(\\d)×\\.","$1krát."],
  ["(\\d)[-\\-~_~-~~~=](([nN]ásobný)|([nN]ásobné)|([nN]ásobná)|([nN]ásobně))\\>","$1$2"],
  ["(\\d)(Násobn)","$1násobn"],
  ["([\\*\\†])§C(\\d)","$1~.$2"],
  ["´","’"],
  ["(.)[‘`'](ll|LL|[sS]|[tT]|[dD]|[mM])\\>","$1’$2"],
  ["(.)[‘`']([nN])[‘`'](.)","$1’$2’$3"],
  ["(\\s)[‘`'](\\d)","$1’$2"],
  ["(\\d\\.)§B?(odst\\.|odstavec|odstavci|řádek|řádku|článek|článku|čl\\.|vět[ay]|paragraf[u]?|par\\.|tabulk[ay]|tab\\.|obrázek|obrázku|obr\\.|fotografie)","$1~S$2"],
  ["(\\d\\.)§A?([lL]eden|[úÚ]nor[a]?|[bB]řezen|[dD]uben|[kK]věten|[čČ]erven|[čČ]ervenec|[sS]rpen|[zZ]áří|[řŘ]íjen|[lL]istopad[u]?|[pP]rosinec|[lL]edna|[bB]řezna|[dD]ubna|[kK]větna|[čČ]ervna|[čČ]ervence|[sS]rpna|[řŘ]íjna|[pP]rosince)\\>","$1~S$2"],
  ["\\<([lL]eden|[úÚ]nor[a]?|[bB]řezen|[dD]uben|[kK]věten|[čČ]erven|[čČ]ervenec|[sS]rpen|[zZ]áří|[řŘ]íjen|[lL]istopad[u]?|[pP]rosinec|[lL]edna|[bB]řezna|[dD]ubna|[kK]větna|[čČ]ervna|[čČ]ervence|[sS]rpna|[řŘ]íjna|[pP]rosince)\\>§A([0-9]{4})","$1~S$2"],
  ["(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A?(\\d{4})?","$1~S$2~S$3"],
  ["(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A–§A?","$1~S$2–"],
  ["(\\d{4})§A?[-\\-~_~-~~]§A?(\\d{4})","$1–$2"],
  ["(\\d{1,2}\\.)§A?[-\\-~_~-~~]§A?(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A?(\\d{4})?","$1–$2~S$3~S$4"],
  ["(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A?[-\\-~_~-~~]§A?(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A?(\\d{4})?","$1~S$2–$3~S$4~S$5"],
  ["(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A?(\\d{4})?§A?[-\\-~_~-~~]§A?(\\d{1,2}\\.)§A?(\\d{1,2}\\.)§A?(\\d{4})?","$1~S$2~S$3~=$4~S$5~S$6"],
  ["(\\u\\w+)§B([IVXLCDM]+\\.)","$1~S$2"],
  ["\\<(\\d+)[~m~>~f~|~S~s~/~.~3~4~% ]+(\\d{3})","$1~<$2"],
  ["(\\.)[~m~>~f~|~s~S~<~/~.~3~4~% ]?(:)§B(\\+)(\\d)","$1$2~S$3$4"],
  ["§B~=(§B)","~S~=$1"],
  ["(\\.)§C([\\)\\]\\}])","$1$2"],
 ],
 units:[
  ["(\\d)[~m~>~f~|~s~/~.~3~4~% ]([%‰])","$1~S$2"],
  ["(˚|º)","°"],
  ["[\\°]{2,}","°"],
  ["\\<([\\d]+)§A°(?=[~m~>~f~|~S~s~<~/~.~3~4~% ,:;\\.\\!\\?])","$1°"],
  ["\\<([\\d]+)§C?°(?=[FC]\\>)","$1~.°"],
  ["\\<(\\d+)§C?([pnμmcdkh]?[mlgt])\\>","$1~.$2"],
  ["\\<(\\d+)§C?([pnμmcdkh]?m)(?=2\\>)","$1~.$2"],
  ["\\<(\\d+)§C?([pnμmcdkh]?m)(?=3\\>)","$1~.$2"],
  ["(?<=[~.pnμmcdk]m)[23]\\>","$0",1],
  ["\\<(\\d+)§C?(d[ak]g)\\>","$1~.$2"],
  ["\\<(\\d+)§C?(ha|ar)\\>","$1~.$2"],
  ["\\<(\\d+)§C?([nμmkMGT]?[WVAFΩ])\\>","$1~.$2"],
  ["\\<(\\d+)§C?([mkhMGT]?Pa)\\>","$1~.$2"],
  ["\\<(\\d+)§C?([pnμm]?T)\\>","$1~.$2"],
  ["\\<(\\d+)§C?([m]?mol)\\>","$1~.$2"],
  ["\\<(\\d+)§C?([kMG]?((J)|(Hz)))\\>","$1~.$2"],
  ["\\<(\\d+)§C?([Ks])\\>","$1~.$2"],
  ["\\<(\\d+)§C?((cd)|(lm)|(lx))\\>","$1~.$2"],
  ["\\<(\\d+)§C?([KkMGTPEZY]?[i]?[bB])\\>","$1~.$2"],
  ["\\<(\\d+)§C?([dp]pi|lpc|px|cicero|pica|pixel[ů]?)\\>","$1~.$2"],
  ["\\<(\\d+)§C?[kK][sS]\\>","$1~.ks"],
  ["\\<(\\d+)§C?[kK][čČ]\\>","$1~.Kč"],
  ["\\<(\\d+)§C?[eE][uU][rR][oO]?\\>","$1~.€"],
  ["\\<(\\d+)§C?([\\x{0024}\\x{00a3}\\x{00a5}\\x{20ac}])","$1~.$2"],
  ["\\<[kK][čČ]§C?(\\d+),[-\\-~_~-~~~=]","Kč~.$1,~="],
  ["([\\x{0024}\\x{00a3}\\x{00a5}\\x{20ac}])§C?(\\d+),[~_~=-\\–-]","$1~.$2,~="],
  ["\\<[kK][čČ]§C?(\\d+)(\\s)","Kč~.$1$2"],
  ["([\\x{0024}\\x{00a3}\\x{00a5}\\x{20ac}])§C?(\\d+)(\\s)","$1~.$2$3"],
  ["\\<[kK][čČ]§C?(\\d+,\\d{2})","Kč~.$1"],
  ["([\\x{0024}\\x{00a3}\\x{00a5}\\x{20ac}])§C?(\\d+,\\d{2})","$1~.$2"],
  ["\\<(\\d+),[-\\-~_~-~~~=]§A?([kK][čČ])\\>","$1~.Kč"],
  ["\\<(\\d+),[-\\-~_~-~~~=]§A?([\\x{0024}\\x{00a3}\\x{00a5}\\x{20ac}])","$1~.$2"],
  ["\\<(\\d+)§B?(tis\\.|mil\\.|mld\\.)","$1~.$2"],
 ],
 abbr:[
  ["\\<(\\d+)§B(let|rok|rok[yů]|měsíc|měsíc[eů]|týden|týdn[ůy]|hodin|hodin[ay]|minut|minut[ay]|sekund[ay]|sekund|den|dn[ůíy])\\>","$1~S$2"],
  ["\\<([cC])ca[~m~>~f~|~s~<~/~.~3~4~% \\.]+(.)","$1ca~S$2"],
  ["\\<([vV]iz)[~m~>~f~|~s~<~/~.~3~4~% \\.]+(.)","$1~S$2"],
  ["\\<([čČ][s]?[l]?\\.)§B?(.)","$1~S$2"],
  ["\\<([čČ]ís\\.)§B?(.)","$1~S$2"],
  ["\\<([čČ])\\.?§A?([jJ]|[pP])\\.?§A?\\>","$1.~S$2."],
  ["\\<([pPnN][oa]př\\.|[pP]říp\\.)§B?([^:])","$1~S$2"],
  ["\\<([pPnN][oa]př\\.:|[pP]říp\\.:)§A","$1"],
  ["(\\w)§A?př\\.§A?[kK]r\\.","$1~Spř.~SKr."],
  ["(\\w)§A?př\\.§A?n\\.§A?l\\.","$1~Spř.~Sn.~Sl."],
  ["(\\d)§A?n\\.§A?l\\.","$1~Sn.~Sl."],
  ["(\\d)§A?m\\.?§A?n\\.§A?m\\.","$1~Sm~Sn.~Sm."],
  ["\\<([pP]ozn\\.:?)§B?(.)","$1~S$2"],
  ["\\<([sS]v\\.)§B?(.)","$1~S$2"],
  ["\\<([mM]j\\.):?§B?(.)","$1~S$2"],
  ["\\<([tT][jř]\\.):?§B?(.)","$1~S$2"],
  ["(~2)§B?([\\d\\u])","$1~S$2"],
  ["\\<([zZ]kr\\.):?§B?(.)","$1~S$2"],
  ["\\<([tT]z[vn]\\.):?§B?(.)","$1~S$2"],
  ["\\<([zZ]n\\.):?§B?(.)","$1~S$2"],
  ["\\<([oO]br\\.):?§B?(.)","$1~S$2"],
  ["\\<([sS]tr\\.):?§B?(.)","$1~S$2"],
  ["\\<([tT]ab\\.):?§B?(.)","$1~S$2"],
  ["\\<([pP]ísm\\.):?§A?(.)","$1~S$2"],
  ["\\<([oO]dst\\.):?§A?(.)","$1~S$2"],
  ["\\<([rR]\\.)§B?(\\d)","$1~S$2"],
  ["\\<([rR]\\.)§A?č\\.§A?(:?)§A","$1~Sč.$2 "],
  ["\\<([čČ]\\.)§A?op\\.§A?(:?)§A","$1~Sop.$2 "],
  ["§B(a[pj]\\.)","~S$1"],
  ["§B(a[t]?pod\\.)","~S$1"],
  ["§B(at[dp]\\.)","~S$1"],
  ["§Ba§B?kol\\.","~Sa~Skol."],
  ["§Bet§B?al\\.","~Set~Sal."],
  [",?§As\\.§A?p\\.",", s.~Sp."],
  [",?§Av\\.§A?o\\.§A?s\\.",", v.~So.~Ss."],
  [",?§Av\\.§A?v\\.§A?i\\.",", v.~Sv.~Si."],
  [",?§Ao\\.§A?p\\.§A?s\\.",", o.~Sp.~Ss."],
  [",?§As\\.§A?r\\.§A?o\\.",", s.~Sr.~So."],
  [",?§Aspol\\.§A?s\\.?§A?r\\.§A?o\\.",", spol.~Ss~Sr.~So."],
  ["(?<!\\.),?§A([ako]\\.)§A?s\\.",", $1~Ss."],
  ["\\<(ČSN|ON|STN|ISO|DIN|ISO/IEC|IEC|IECQ)§B(\\d)","$1~S$2"],
  ["\\<(ÖNORM|GB/T)§B(\\d)","$1~S$2"],
  ["\\<(issn|ISSN)§A?(:?)§A?(\\d{4})§A?[-~=~_]§A?(\\d{4})","$1~S$3-$4"],
  ["\\<(isbn|ISBN)§A?(:?)§A?(\\d+)§A?[-~=~_]§A?(\\d+)§A?[-~=~_]§A?(\\d+)§A?[-~=~_]§A?(\\d+)","$1~S$3-$4-$5-$6"],
  ["\\<(isbn|ISBN)§A?(:?)§A?(\\d+)§A?[-~=~_]§A?(\\d+)§A?[-~=~_]§A?(\\d+)§A?[-~=~_]§A?(\\d+)§A?[-~=~_]§A?(\\d+)","$1~S$3-$4-$5-$6-$7"],
 ],
 titles:[
  ["\\<([pP][íÍ]?)\\.","$1.~S"],
  ["\\<([sS][lL])\\.","$1.~S"],
  ["\\<[bB][cC]\\.§B?","Bc.~S"],
  ["\\<[bB][cC][aA]\\.§B?","BcA.~S"],
  ["\\<[mM][gG][rR]\\.§B?","Mgr.~S"],
  ["\\<[mM][gG][rR]?[aA]\\.§B?","MgA.~S"],
  ["\\<[iI][nN][gG]\\.§B?","Ing.~S"],
  ["\\<Ing\\.~S[aA][rR][cC][hH]\\.§C?","Ing.~Sarch.~S"],
  ["\\<[jJ][uU][dD][rR]\\.§B?","JUDr.~S"],
  ["\\<[iI][cC][dD][rR]\\.§B?","ICDr.~S"],
  ["\\<[mM][dD][dD][rR]\\.§B?","MDDr.~S"],
  ["\\<[mM][sS][dD][rR]\\.§B?","MSDr.~S"],
  ["\\<[mM][uU][dD][rR]\\.§B?","MUDr.~S"],
  ["\\<[mM][vV][dD][rR]\\.§B?","MVDr.~S"],
  ["\\<[pP][aA][eE][dD][rR]\\.§B?","PaeDr.~S"],
  ["\\<[pP][hH][aA][rR][mM][dD][rR]\\.§B?","PharmDr.~S"],
  ["\\<[pP][hH][dD][rR]\\.§B?","PhDr.~S"],
  ["\\<[pP][hH][mM][rR]\\.§B?","PhMr.~S"],
  ["\\<[rR][nN][dD][rR]\\.§B?","RNDr.~S"],
  ["\\<[rR][sS][dD][rR]\\.§B?","RSDr.~S"],
  ["\\<[rR][cC][dD][rR]\\.§B?","RCDr.~S"],
  ["\\<[rR][tT][dD][rR]\\.§B?","RTDr.~S"],
  ["\\<[tT][hH][dD][rR]\\.§B?","ThDr.~S"],
  ["\\<[tT][hH][lL][iI][cC]\\.§B?","ThLic.~S"],
  ["\\<[tT][hH][mM][gG][rR]\\.§B?","ThMgr.~S"],
  ["\\<[dD][rR]\\.§B?","Dr.~S"],
  ["\\<[aA][kK][aA][dD]\\.§B?","akad.~S"],
  ["\\<[pP][rR][oO][fF]\\.§B?","prof.~S"],
  ["\\<[dD][oO][cC]\\.§B?","doc.~S"],
  ["([\\.!\\?~e]) doc\\.~S","$1 Doc.~S"],
  ["([\\.!\\?~e]) akad\\.~S","$1 Akad.~S"],
  ["([\\.!\\?~e]) prof\\.~S","$1 Prof.~S"],
  [",?§A[dD][iI][sS]\\.",",~SDiS."],
  [",?§A[pP][hH]\\.§A?[dD]\\.",",~SPh.D."],
  [",?§A[tT][hH]\\.§A?[dD]\\.",",~STh.D."],
  [",?§A[cC][sS][cC]\\.",",~SCSc."],
  [",?§A[dD][sS][cC]\\.",",~SDSc."],
  [",?§A[dD][rR][sS][cC]\\.",",~SDrSc."],
  ["\\<[dD][iI][pP][lL]\\.([~m~>~f~|~s~<~/~3~4~% ]*)Ing\\.","Dipl.~SIng."],
  [",?§A[bB][bB][aA]\\>",",~SBBA"],
  [",?§A[mM][bB][aA]\\>",",~SMBA"],
  [",?§A[dD][bB][aA]\\>",",~SDBA"],
  [",?§A[bB][pP][aA]\\>",",~SBPA"],
  [",?§A[mM][pP][aA]\\>",",~SMPA"],
  [",?§A[bB]\\.§A?[tT][hH]\\>\\.?",",~SB.Th."],
  [",?§A[mM]\\.§A?[tT][hH]\\>\\.?",",~SM.Th."],
  ["(?<!\\d),?§A[bB]\\.§A?[aA]\\>\\.?",",~SB.A."],
  ["(?<!\\d),?§A[mM]\\.§A?[aA]\\>\\.?",",~SM.A."],
  [",?§A[bB][sS][cC]\\>\\.?",",~SBsc."],
  [",?§A[mM][sS][cC]\\>\\.?",",~SMsc."],
  ["\\<[vV][oO][jJ]\\.§B?(\\u)","voj.~S$1"],
  ["\\<[sS][vV][oO][bB]\\.§B?(\\u)","svob.~S$1"],
  ["\\<[dD][eE][sS]\\.§B?(\\u)","des.~S$1"],
  ["\\<[čČ][eE][tT]\\.§B?(\\u)","čet.~S$1"],
  ["\\<[rR][tT][nN]\\.§B?(\\u)","rtn.~S$1"],
  ["\\<[rR][tT][mM]\\.§B?(\\u)","rtm.~S$1"],
  ["\\<[nN][rR][tT][mM]\\.§B?(\\u)","nrtm.~S$1"],
  ["\\<[šŠ][rR][tT][mM]\\.§B?(\\u)","šrtm.~S$1"],
  ["\\<[pP][pP][rR][aA][pP]\\.§B?(\\u)","pprap.~S$1"],
  ["\\<[pP][rR][aA][pP]\\.§B?(\\u)","prap.~S$1"],
  ["\\<[nN][pP][rR][aA][pP]\\.§B?(\\u)","nprap.~S$1"],
  ["\\<[šŠ][pP][rR][aA][pP]\\.§B?(\\u)","šprap.~S$1"],
  ["\\<[pP][pP][oO][rR]\\.§B?(\\u)","ppor.~S$1"],
  ["\\<[pP][oO][rR]\\.§B?(\\u)","por.~S$1"],
  ["\\<[nN][pP][oO][rR]\\.§B?(\\u)","npor.~S$1"],
  ["\\<[kK][pP][tT]\\.§B?(\\u)","kpt.~S$1"],
  ["\\<[mM][jJ][rR]\\.§B?(\\u)","mjr.~S$1"],
  ["\\<[pP][pP][lL][kK]\\.§B?(\\u)","pplk.~S$1"],
  ["\\<[pP][lL][kK]\\.§B?(\\u)","plk.~S$1"],
  ["\\<[gG][eE][nN]\\.§B?(\\u)","gen.~S$1"],
  ["\\<[gG][eE][nN][pP][oO][rR]\\.§B?(\\u)","genpor.~S$1"],
  ["\\<[gG][eE][nN][mM][jJ][rR]\\.§B?(\\u)","genmjr.~S$1"],
  ["\\<[bB][rR][iI][gG]\\.§B?gen.","brig.~Sgen."],
  ["\\<[aA][rR][mM]\\.§B?gen.","arm.~Sgen."],
  ["\\.~S§A",".~S"],
 ],
 ordinals:[
  ["\\<(\\d+)[~m~>~f~|~S~s~<~/~.~3~4~% \\.](st|[nr]d|th)\\>","$1$2"],
  ["(?<=\\d)(st|[nr]d|th)\\>","$0",1],
 ],
 urls:[
  ["\\<(\\w|\\+|-|_|\\.)+@(\\w|\\+|-|_|\\.)+\\>","a",2],
  ["\\<(http:|https:|ftp:|sftp:|ftps:)(//)[0-9a-zA-Z/\\-\\+#$~^&\\[\\]\\.\\?=@_%]+\\>","a",2],
  ["\\<(ftp.|sftp.|ftps.)[0-9a-zA-Z/\\-\\+#$~^&\\[\\]\\.\\?=@_%]+\\>","a",2],
  ["\\<(http[s]?://.*)~.&~.","$1&"],
 ],

};

const GROUPS = [
  { k: 'stdsp',    sk: 'Všetky medzery na štandardné', en: 'All spaces to regular spaces' },
  { k: 'quotes',   sk: 'Úvodzovky a apostrofy („ “ ‚ ‘)', en: 'Quotation marks and apostrophes (“ ” ‘ ’)' },
  { k: 'spaces',   sk: 'Nadbytočné medzery', en: 'Extra spaces' },
  { k: 'tabs',     sk: 'Nadbytočné tabulátory', en: 'Extra tabs' },
  { k: 'prep',     sk: 'Predložky a spojky na konci riadku', en: '', skOnly: true },
  { k: 'general',  sk: 'Všeobecné chyby (interpunkcia, dátumy, čísla…)', en: 'General fixes (punctuation, ellipsis, brackets…)' },
  { k: 'abbr',     sk: 'Skratky a normy (tzv., č., ISBN…)', en: 'Abbreviations (No., Fig., p., a.m./p.m.)' },
  { k: 'units',    sk: 'Jednotky a meny', en: 'Units (5 kg, 20°C)' },
  { k: 'titles',   sk: 'Tituly a hodnosti', en: 'Titles (Mr., Dr., Prof.)' },
  { k: 'dash',     sk: 'Spojovník s medzerami → pomlčka (a – b, 10 – 20 → 10–20)', en: 'Spaced hyphen → dash (a - b, 10 - 20 → 10–20)' },
  { k: 'hyph',     sk: 'Spojovníky na konci riadkov (mäkký + pevný)', en: '', skOnly: true },
  { k: 'ordinals', sk: 'Anglické ordinály (1st, 2nd…)', en: 'Ordinals (1st, 2nd → superscript)' },
  { k: 'urls',     sk: 'URL a e-mailové adresy (bez zalomenia)', en: 'URLs and e-mail addresses (no line break)' }
];

const CS_LABELS = {
  stdsp: 'Všechny mezery na standardní',
  quotes: 'Uvozovky a apostrofy („ “ ‚ ‘)',
  spaces: 'Nadbytečné mezery',
  tabs: 'Nadbytečné tabulátory',
  prep: 'Předložky a spojky na konci řádku',
  general: 'Obecné chyby (interpunkce, data, čísla…)',
  abbr: 'Zkratky a normy (tzv., č., ISBN…)',
  units: 'Jednotky a měny',
  titles: 'Tituly a hodnosti',
  dash: 'Spojovník s mezerami → pomlčka (a – b, 10 – 20 → 10–20)',
  hyph: 'Spojovníky na konci řádků (měkký + pevný)',
  ordinals: 'Anglické ordinály (1st, 2nd…)',
  urls: 'URL a e-mailové adresy (bez zalomení)'
};
GROUPS.forEach(g => { g.cs = CS_LABELS[g.k]; });

// ---- Anglické pravidlá (skupiny, ktoré v angličtine nahrádzajú slovenské) ----
const EN = {
 quotes: [
  ["\"([\\l\\u]|\\d)", "“$1"],
  ["([\\l\\u]|\\d|[\\.,\\!\\?:;\\)])\"", "$1”"],
  ["(^|[\\s\\(\\[“])'([\\l\\u])", "$1‘$2"],
  ["([\\l\\u]|\\d|[\\.,\\!\\?:;\\)])'", "$1’"],
 ],
 general: [
  ["§A+([\\.;,\\!\\?~e])", "$1"],
  ["([\\l\\)\\]\\}]),([\\l\\u])", "$1, $2"],
  ["(\\.{3})|(~e{2,})|(~e\\.)", "~e"],
  ["\\.{2,}", "."],
  [",{2,}", ","],
  [",\\.", "."],
  ["([;:]){2,}", "$1"],
  ["(\\!\\!\\!)[\\!\\?]+", "$1"],
  ["(\\?\\?\\?)[\\!\\?]+", "$1"],
  ["\\>\\?\\?(?!\\?)", "?"],
  ["\\>\\!\\!(?!\\!)", "!"],
  ["(\\!\\?)\\!", "$1"],
  ["(\\?\\!)\\?", "$1"],
  ["([\\(\\{\\[])§A+", "$1"],
  ["§A+([\\)\\]\\}])", "$1"],
  ["~6[~m~>~f~|~S~<~/~.~3~4~% ]*(\\d)", "~6~S$1"],
  ["´", "’"],
  ["(.)[‘`'](ll|LL|[sS]|[tT]|[dD]|[mM]|re|RE|ve|VE)\\>", "$1’$2"],
  ["(\\s)[‘`'](\\d)", "$1’$2"],
  ["(\\d{4})§A?[-\\-~_~-~~]§A?(\\d{4})", "$1–$2"],
  ["(\\d)[~m~>~f~|~S~s~<~/~.~3~4~% ]+([%‰])", "$1$2"],
 ],
 abbr: [
  ["\\<(No|Nos|Fig|Figs|Tab|Eq|Eqs|Ch|Sec|Art|Vol|Vols|Ref|Dept|Ex|App|Pt)\\.§B?(\\d)", "$1.~S$2"],
  ["\\<(p|pp)\\.§B?(\\d)", "$1.~S$2"],
  ["(\\d)§A?([aApP]\\.[mM]\\.)", "$1~S$2"],
  ["(\\d)§A?([aApP][mM])\\>", "$1~S$2"],
 ],
 titles: [
  ["\\<(Mr|Mrs|Ms|Mx|Dr|Prof|Rev|Hon|Gen|Col|Capt|Lt|Sgt|Sen|Rep|Gov|St|Mt)\\.§B?(\\u)", "$1.~S$2"],
 ],
 dashEm: [
  ["(\\d)[ ~S]+[-‐‑−–]{1,2}[ ~S]+(\\d)", "$1–$2"],
  ["[ ~S]+[-‐‑−–—]{1,2}[ ~S]+", "—"],
  ["([\\l\\u])--([\\l\\u])", "$1—$2"],
 ],
 dashEn: [
  ["(\\d)[ ~S]+[-‐‑−]{1,2}[ ~S]+(\\d)", "$1–$2"],
  ["[ ~S]+[-‐‑−—]{1,2}[ ~S]+", "~S– "],
  ["([\\l\\u])--([\\l\\u])", "$1~S– $2"],
 ],
};
// jednotky: slovenské SI pravidlá bez českých mien, ks, tis. a bez medzery pred % a °C
EN.units = RULES.units.filter(r => !(
  r[0].includes('[kK][čČ]') || r[0].includes('[eE][uU]') || r[0].includes('[kK][sS]') ||
  r[0].includes('x{0024}') || r[0].includes('tis\\.') || r[0].includes('%‰') || r[0].includes('(?=[FC]') || r[0].includes('([Ks])')));

function rulesFor(key, lang, dashStyle) {
  if (lang === 'en') {
    if (key === 'prep' || key === 'hyph') return [];
    if (key === 'dash') return dashStyle === 1 ? EN.dashEn : EN.dashEm;
    if (EN[key]) return EN[key];
  }
  return RULES[key];
}

// ---- Texty rozhrania ----
const I18N = {
  sk: {
    title: 'TypoClean – typografické opravy',
    scopeGroup: 'Rozsah a pevná medzera',
    scope: 'Spracovať',
    scopeItems: ['Vybrané textové rámce (vrátane zreťazených, poznámok a tabuliek)', 'Celý dokument'],
    nbsp: 'Typ pevnej medzery pri jednotkách',
    nbspItems: ['Štandardná', 'Tenká', 'Šestinová'],
    dashStyle: 'Štýl pomlčky',
    dashItems: ['Pomlčka bez medzier (—)', 'Pomlčka s medzerami ( – )'],
    fixes: 'Opravy',
    needDoc: 'Skript vyžaduje otvorený dokument.',
    noText: 'V dokumente nie je žiadny text.',
    pickFrame: 'Vyberte aspoň jeden textový rámec.',
    done: (n) => 'Celkom bolo vykonaných ' + n + ' opráv.',
    none: 'Nebola vykonaná žiadna oprava!',
    skipped: (n) => '\nPreskočené texty: ' + n
  },
  cs: {
    title: 'TypoClean – typografické opravy',
    scopeGroup: 'Rozsah a pevná mezera',
    scope: 'Zpracovat',
    scopeItems: ['Vybrané textové rámečky (včetně propojených, poznámek a tabulek)', 'Celý dokument'],
    nbsp: 'Typ pevné mezery u jednotek',
    nbspItems: ['Standardní', 'Tenká', 'Šestinová'],
    dashStyle: 'Styl pomlčky',
    dashItems: ['Pomlčka bez mezer (—)', 'Pomlčka s mezerami ( – )'],
    fixes: 'Opravy',
    needDoc: 'Skript vyžaduje otevřený dokument.',
    noText: 'V dokumentu není žádný text.',
    pickFrame: 'Vyberte alespoň jeden textový rámeček.',
    done: (n) => 'Celkem bylo provedeno ' + n + ' oprav.',
    none: 'Nebyla provedena žádná oprava!',
    skipped: (n) => '\nPřeskočené texty: ' + n
  },
  en: {
    title: 'TypoClean – typographic cleanup',
    scopeGroup: 'Scope and non-breaking space',
    scope: 'Process',
    scopeItems: ['Selected text frames (incl. linked frames, footnotes and tables)', 'Entire document'],
    nbsp: 'Non-breaking space type for units',
    nbspItems: ['Standard', 'Thin', 'Sixth-em'],
    dashStyle: 'Dash style',
    dashItems: ['Em dash, no spaces (—)', 'En dash with spaces ( – )'],
    fixes: 'Fixes',
    needDoc: 'This script requires an open document.',
    noText: 'The document contains no text.',
    pickFrame: 'Select at least one text frame.',
    done: (n) => n + ' fix(es) made.',
    none: 'No corrections were made!',
    skipped: (n) => '\nSkipped texts: ' + n
  }
};

const SP = {
  m: '\u2003', '>': '\u2002', f: '\u2001', '|': '\u200A', S: '\u00A0', s: '\u202F', '<': '\u2009',
  '/': '\u2007', '.': '\u2008', '3': '\u2004', '4': '\u2005', '%': '\u2006', e: '\u2026', '6': '\u00A7',
  '2': '\u00A9', _: '\u2014', '=': '\u2013', '-': '\u00AD', '~': '\u2011', "'": "'"
};
const hex = (ch) => '\\u{' + ch.codePointAt(0).toString(16) + '}';
const SYNTAX = '^$\\.*+?()[]{}|/';

// GREP-style pattern -> JavaScript RegExp (flags gmu)
function convFind(src) {
  src = src.replace(/§([ABC])/g, (_, k) => CLS[k]);
  let out = '', inCls = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      const n = src[++i];
      if (n === '<') out += '(?<![\\p{L}\\p{N}_])';
      else if (n === '>') out += '(?![\\p{L}\\p{N}_])';
      else if (n === 'l') out += '\\p{Ll}';
      else if (n === 'u') out += '\\p{Lu}';
      else if (n === 'w') out += inCls ? '\\p{L}\\p{N}_' : '[\\p{L}\\p{N}_]';
      else if (n === 'x' && src[i + 1] === '{') { const j = src.indexOf('}', i); out += '\\u{' + src.slice(i + 2, j) + '}'; i = j; }
      else if (n === 'd' || n === 't' || n === 's' || n === 'n' || n === 'r') out += '\\' + n;
      else if (n === '-') out += inCls ? '\\-' : '-';
      else if (SYNTAX.includes(n)) out += '\\' + n;
      else out += n;
    } else if (c === '~' && SP[src[i + 1]] !== undefined) {
      out += hex(SP[src[++i]]);
    } else {
      if (c === '[' && !inCls) inCls = true;
      else if (c === ']' && inCls) inCls = false;
      out += c;
    }
  }
  return new RegExp(out, 'gmu');
}

// Zmeň-reťazec: ~. = zvolená pevná medzera, ~< = tenká medzera
function convChange(src, nb) {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '~' && i + 1 < src.length) {
      const n = src[i + 1];
      if (n === '.') { out += nb; i++; continue; }
      if (SP[n] !== undefined) { out += SP[n]; i++; continue; }
    }
    out += c;
  }
  return out;
}

function expand(rep, m) {
  return rep.replace(/\$(\d|&|\$)/g, (_, k) => k === '$' ? '$' : k === '&' ? m[0] : (m[+k] === undefined ? '' : m[+k]));
}

const URL_RE = /(?:https?:|ftps?:|sftp:)\/\/\S+|\bwww\.\S+|\S+@\S+/g;
function inUrl(text, pos) {
  URL_RE.lastIndex = 0; let u;
  while ((u = URL_RE.exec(text)) !== null) if (pos >= u.index && pos < u.index + u[0].length) return true;
  return false;
}

// Vráti zoznam úprav pre text: {begin,end,text} (text) alebo {begin,end,kind} (formátovanie)
function computeEdits(text, rule, nb) {
  const re = rule.re, edits = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    const b = m.index, e = b + m[0].length;
    if (rule.noUrl && inUrl(text, b)) continue;
    if (rule.kind) { edits.push({ begin: b, end: e, kind: rule.kind }); continue; }
    const rep = expand(rule.change(nb), m);
    if (rep === m[0]) continue;
    let p = 0;
    while (p < rep.length && p < m[0].length && rep[p] === m[0][p]) p++;
    let s = 0;
    while (s < rep.length - p && s < m[0].length - p && rep[rep.length - 1 - s] === m[0][m[0].length - 1 - s]) s++;
    edits.push({ begin: b + p, end: e - s, text: rep.slice(p, rep.length - s) });
  }
  return edits;
}

function compileRules(groupKeys, lang, dashStyle) {
  const list = [];
  for (const g of groupKeys)
    for (const r of rulesFor(g, lang, dashStyle)) {
      const src = r[1];
      // voliteľná medzera „§B?“ nesmie nechať už existujúcu pevnú medzeru, inak by sa pri opakovanom spustení pridávala ďalšia
      list.push({ re: convFind(r[0].replace(/§B\?/g, '§B?(?!~S)')), change: (nb) => convChange(src, nb), kind: r[2] || 0, noUrl: g === 'hyph' });
    }
  return list;
}

function isOk(result) { return (result?.value ?? result) == DialogResult.Ok.value; }

function sel(doc, node, b, e) {
  const s = Selection.create(doc, node);
  s.addSubSelectionForNode(node, TextSelection.create([{ begin: b, end: e }]));
  return s;
}

function flowOf(node) {
  try {
    const tfi = node.textFrameInterface;
    const fl = tfi && tfi.textFlowNodes;
    if (fl && fl.length) return Array.from(fl);
  } catch (e) { }
  return [node];
}

// text celého príbehu (všetky zreťazené rámce) + mapa „index v texte → pozícia v príbehu“.
// 1) Kotvy (vložená tabuľka, odkaz na poznámku) zaberajú v príbehu jednu pozíciu, ale getText() ich vynecháva.
// 2) Znak mimo základnej roviny (napr. emoji) má v texte JS dĺžku 2, v príbehu je to jedna pozícia.
// Obe odchýlky posúvajú pozície za sebou, preto sa používa mapa (charPos === null = pozície sa zhodujú).
function readStory(anchor) {
  try {
    const s = anchor.story, t = s.getText(), n = s.length;
    if (t.length === n && !/[\uD800-\uDBFF]/.test(t)) return { text: t, charPos: null };
    const charPos = [];
    let i = 0;
    for (const g of Array.from(s.glyphs)) { if (g.isCharGlyph) charPos.push(i); i++; }
    const cps = Array.from(t);
    if (cps.length !== charPos.length) return null;
    const cpOf = new Array(t.length);
    let u = 0;
    for (let k = 0; k < cps.length; k++) for (let j = 0; j < cps[k].length; j++) cpOf[u++] = k;
    return { text: t, charPos, cpOf };
  } catch (e) { return null; }
}

// rozsah [b,e) v texte -> rozsah pozícií v príbehu (null = úpravu treba preskočiť: zasahuje kotvu alebo polovicu páru)
function mapRange(st, b, e) {
  if (!st.charPos) return [b, e];
  const { charPos, cpOf, text } = st;
  const split = (u) => u > 0 && u < text.length && cpOf[u] === cpOf[u - 1];
  if (split(b) || split(e)) return null;
  if (e === b) {
    const p = b < text.length ? charPos[cpOf[b]] : (charPos.length ? charPos[charPos.length - 1] + 1 : 0);
    return [p, p];
  }
  const k0 = cpOf[b], k1 = cpOf[e - 1], p0 = charPos[k0], p1 = charPos[k1] + 1;
  if (p1 - p0 !== k1 - k0 + 1) return null;
  return [p0, p1];
}

// poznámky pod čiarou sú skryté potomkovia rámca typu StoryPin; každá má vlastný príbeh
function notesOf(frame) {
  const res = [];
  try {
    for (let p = frame.getFirstChild(NodeChildType.StoryPin); p; p = p.nextSibling) if (p.isTextNode) res.push(p);
  } catch (e) { }
  return res;
}

// každý príbeh je zastúpený jedným záznamom {node, fl, ref}: fl = zreťazené rámce, ref = rámec, podľa ktorého sa určuje spread (pre poznámky a vložené tabuľky)
function collectFrames(doc, wholeDoc) {
  const seen = new Set(), items = [];
  const add = (n, ref) => {
    if (!n.isTextNode) return;
    const fl = flowOf(n);
    const ids = fl.map(f => String(f.nodeId));
    if (ids.some(id => seen.has(id))) return;
    ids.forEach(id => seen.add(id));
    items.push({ node: fl[0], fl, ref: ref || null });
    for (const f of fl) for (const note of notesOf(f)) add(note, ref || f);
  };
  if (!wholeDoc) {
    for (const n of doc.selection.nodes.toArray()) add(n, null);
    return items;
  }
  (function walk(x) {
    for (let c = x.firstChild; c; c = c.nextSibling) { add(c, null); walk(c); }
  })(doc.rootNode);
  return items;
}

// úpravy textu fungujú len na uzloch aktuálneho spreadu (inak COMMAND_FAILED); zreťazený text môže ležať na viacerých spreadoch
function sameNode(a, b) {
  try { return !!a && !!b && String(a.nodeId) === String(b.nodeId); } catch (e) { return false; }
}
function spreadOf(n) { try { return n.spread || null; } catch (e) { return null; } }
function setSpread(doc, sp) {
  if (!sp || sameNode(doc.currentSpread, sp)) return;
  try { doc.executeCommand(DocumentCommand.createSetCurrentSpread(sp)); } catch (e) { }
}
// vráti uzol, cez ktorý sa bude upravovať príbeh (a podľa potreby prepne spread)
function editNodeFor(doc, item) {
  if (item.ref) { setSpread(doc, spreadOf(item.ref)); return item.node; }
  for (const f of item.fl) if (sameNode(spreadOf(f), doc.currentSpread)) return f;
  setSpread(doc, spreadOf(item.fl[0]));
  return item.fl[0];
}

function processFrame(doc, item, rules, nb, stats) {
  const node = editNodeFor(doc, item);
  for (const rule of rules) {
    const st = readStory(node);
    if (st === null) { stats.skipped++; return; }
    const edits = computeEdits(st.text, rule, nb);
    if (!edits.length) continue;
    const b = CompoundCommandBuilder.create();
    let applied = 0;
    for (let i = edits.length - 1; i >= 0; i--) {
      const x = edits[i];
      const r = mapRange(st, x.begin, x.end);
      if (!r) continue;
      const s = sel(doc, node, r[0], r[1]);
      if (x.kind === 1) b.addCommand(DocumentCommand.createFormatText(s, StoryDelta.createSuperSubType(SuperSubType.Superscript)));
      else if (x.kind === 2) b.addCommand(DocumentCommand.createFormatText(s, StoryDelta.createIsNoBreak(true)));
      else b.addCommand(DocumentCommand.createSetText(s, x.text));
      applied++;
    }
    if (!applied) continue;
    doc.executeCommand(b.createCommand());
    stats.count += applied;
  }
}

function chooseLanguage() {
  const dlg = Dialog.create('TypoClean');
  const col = dlg.addColumn();
  const g = col.addGroup('Jazyk / Jazyk / Language');
  const combo = g.addComboBox('Jazyk textu / Language', ['Slovenčina', 'Čeština', 'English'], 0);
  if (!isOk(dlg.runModal())) return null;
  return ['sk', 'cs', 'en'][combo.selectedIndex] || 'sk';
}

function main() {
  const doc = Document.current;
  if (!doc) { alert(I18N.sk.needDoc + '\n' + I18N.cs.needDoc + '\n' + I18N.en.needDoc); return; }
  const lang = chooseLanguage();
  if (!lang) return;
  const t = I18N[lang];
  const hasSel = doc.selection.nodes.toArray().some(n => n.isTextNode);

  const dlg = Dialog.create(t.title);
  const col = dlg.addColumn();
  const g0 = col.addGroup(t.scopeGroup);
  const scope = g0.addComboBox(t.scope, t.scopeItems, hasSel ? 0 : 1);
  const nbsp = g0.addComboBox(t.nbsp, t.nbspItems, 0);
  const dashStyle = lang === 'en' ? g0.addComboBox(t.dashStyle, t.dashItems, 0) : null;
  const g1 = col.addGroup(t.fixes);
  const groups = GROUPS.filter(g => !(g.skOnly && lang === 'en'));
  const sw = {};
  for (const g of groups) sw[g.k] = g1.addSwitch(g[lang], true);
  if (!isOk(dlg.runModal())) return;

  run(doc, scope.selectedIndex === 1, ['\u00A0', '\u202F', '\u2006'][nbsp.selectedIndex] || '\u00A0',
    groups.map(g => g.k).filter(k => sw[k].value), lang, dashStyle ? dashStyle.selectedIndex : 0);
}

function run(doc, wholeDoc, nb, keys, lang, dashStyle) {
  const t = I18N[lang];
  const frames = collectFrames(doc, wholeDoc);
  if (!frames.length) { alert(wholeDoc ? t.noText : t.pickFrame); return; }
  const rules = compileRules(keys, lang, dashStyle);
  const stats = { count: 0, skipped: 0 };
  let origSpread = null;
  try { origSpread = doc.currentSpread; } catch (e) { }
  for (const f of frames) {
    try { processFrame(doc, f, rules, nb, stats); } catch (e) { console.log('Error: ' + e); stats.skipped++; }
  }
  setSpread(doc, origSpread);
  alert((stats.count ? t.done(stats.count) : t.none) + (stats.skipped ? t.skipped(stats.skipped) : ''));
}

main();
