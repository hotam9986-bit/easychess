export type OpeningLang = 'en' | 'uz' | 'ru';

export interface OpeningEntry {
  eco: string;
  moves: string[];
  name: Record<OpeningLang, string>;
}

export interface OpeningMatch {
  eco: string;
  name: Record<OpeningLang, string>;
  plyCount: number;
}

export function normalizeSan(san: string): string {
  return san.trim().replace(/[+#!?]+$/g, '');
}

const RAW_OPENINGS: Array<[string, string, string, string, string]> = [
  // A00-A39: Flank openings
  ['A00', 'g4', "Grob's Attack", 'Grob hujumi', 'Атака Гроба'],
  ['A00', 'b4', 'Polish Opening', 'Polyak debyuti', 'Польский дебют'],
  ['A00', 'c3', 'Saragossa Opening', 'Saragosa debyuti', 'Сарагосское начало'],
  ['A00', 'e3', "Van't Kruijs Opening", 'Vant Kryoys debyuti', 'Дебют Ван Круйса'],
  ['A00', 'Nc3', 'Van Geet Opening', 'Van Git debyuti', 'Дебют Ван Гета'],
  ['A01', 'b3', "Nimzo-Larsen Attack", 'Nimso-Larsen hujumi', 'Дебют Ларсена'],
  ['A02', 'f4', "Bird's Opening", 'Berd debyuti', 'Дебют Берда'],
  ['A03', 'f4 d5', "Bird's Opening: Dutch Variation", 'Berd debyuti: Gollandcha variant', 'Дебют Берда: голландский вариант'],
  ['A04', 'Nf3', 'Réti Opening', 'Reti debyuti', 'Дебют Рети'],
  ['A05', 'Nf3 Nf6', 'Réti Opening: King’s Indian Attack', 'Reti debyuti', 'Дебют Рети'],
  ['A06', 'Nf3 d5', 'Réti Opening: Classical', 'Reti debyuti: klassik', 'Дебют Рети: классический'],
  ['A07', 'Nf3 d5 g3', "King's Indian Attack", 'Qadimgi hindcha hujum', 'Староиндийское начало'],
  ['A09', 'Nf3 d5 c4', 'Réti Opening: Advance', 'Reti debyuti: c4 yurishi', 'Дебют Рети'],
  ['A10', 'c4', 'English Opening', 'Inglizcha boshlanish', 'Английское начало'],
  ['A13', 'c4 e6', 'English Opening: Agincourt Defense', 'Inglizcha boshlanish: Azenkur himoyasi', 'Английское начало: защита Азенкур'],
  ['A15', 'c4 Nf6', 'English Opening: Anglo-Indian', 'Inglizcha boshlanish: anglo-hindcha', 'Английское начало: англо-индийская'],
  ['A16', 'c4 Nf6 Nc3', 'English Opening: Anglo-Indian', 'Inglizcha boshlanish: anglo-hindcha', 'Английское начало'],
  ['A20', 'c4 e5', 'English Opening: Reversed Sicilian', 'Inglizcha boshlanish: teskari Sitsiliyacha', 'Английское начало: сицилианская в первой руке'],
  ['A21', 'c4 e5 Nc3', 'English Opening: Reversed Sicilian', 'Inglizcha boshlanish', 'Английское начало'],
  ['A22', 'c4 e5 Nc3 Nf6', 'English Opening: Two Knights', 'Inglizcha boshlanish: ikki ot', 'Английское начало: два коня'],
  ['A28', 'c4 e5 Nc3 Nf6 Nf3 Nc6', 'English Opening: Four Knights', 'Inglizcha boshlanish: to‘rt ot', 'Английское начало: четыре коня'],
  ['A30', 'c4 c5', 'English Opening: Symmetrical', 'Inglizcha boshlanish: simmetrik', 'Английское начало: симметричный вариант'],
  ['A34', 'c4 c5 Nc3', 'English Opening: Symmetrical', 'Inglizcha boshlanish: simmetrik', 'Английское начало: симметричный вариант'],

  // A40-A99: 1.d4 irregular, Benoni, Dutch
  ['A40', 'd4', "Queen's Pawn Game", 'Farzin piyodasi debyuti', 'Дебют ферзевой пешки'],
  ['A40', 'd4 e5', 'Englund Gambit', 'Englund gambiti', 'Гамбит Энглунда'],
  ['A41', 'd4 d6', 'Old Indian / Wade Defense', 'Eski hindcha himoya', 'Староиндийская защита'],
  ['A43', 'd4 c5', 'Old Benoni Defense', 'Eski Benoni himoyasi', 'Старый Бенони'],
  ['A45', 'd4 Nf6', 'Indian Defense', 'Hindcha himoya', 'Индийская защита'],
  ['A45', 'd4 Nf6 Bg5', 'Trompowsky Attack', 'Trompovskiy hujumi', 'Атака Тромповского'],
  ['A46', 'd4 Nf6 Nf3', 'Indian Defense: Knights Variation', 'Hindcha himoya', 'Индийская защита'],
  ['A48', 'd4 Nf6 Nf3 g6', 'London / East Indian', 'Sharqiy hindcha himoya', 'Восточно-индийская защита'],
  ['A48', 'd4 Nf6 Nf3 g6 Bf4', 'London System', 'London tizimi', 'Лондонская система'],
  ['A50', 'd4 Nf6 c4', 'Indian Defense', 'Hindcha himoya', 'Индийская защита'],
  ['A51', 'd4 Nf6 c4 e5', 'Budapest Gambit', 'Budapesht gambiti', 'Будапештский гамбит'],
  ['A52', 'd4 Nf6 c4 e5 dxe5 Ng4', 'Budapest Gambit Accepted', 'Qabul qilingan Budapesht gambiti', 'Принятый будапештский гамбит'],
  ['A53', 'd4 Nf6 c4 d6', 'Old Indian Defense', 'Eski hindcha himoya', 'Староиндийская защита'],
  ['A56', 'd4 Nf6 c4 c5', 'Benoni Defense', 'Benoni himoyasi', 'Защита Бенони'],
  ['A57', 'd4 Nf6 c4 c5 d5 b5', 'Benko Gambit', 'Volga (Benko) gambiti', 'Волжский гамбит'],
  ['A60', 'd4 Nf6 c4 c5 d5 e6', 'Modern Benoni', 'Zamonaviy Benoni', 'Модерн-Бенони'],
  ['A80', 'd4 f5', 'Dutch Defense', 'Gollandcha himoya', 'Голландская защита'],
  ['A85', 'd4 f5 c4 Nf6 Nc3', 'Dutch Defense: Classical', 'Gollandcha himoya: klassik', 'Голландская защита'],
  ['A87', 'd4 f5 c4 Nf6 g3 g6', 'Dutch Defense: Leningrad', 'Gollandcha himoya: Leningrad', 'Голландская защита: ленинградский вариант'],

  // B00-B19: Semi-open (Pirc, Alekhine, Scandinavian, Caro-Kann)
  ['B00', 'e4', "King's Pawn Game", 'Shoh piyodasi debyuti', 'Дебют королевской пешки'],
  ['B00', 'e4 Nc6', 'Nimzowitsch Defense', 'Nimsovich himoyasi', 'Защита Нимцовича'],
  ['B00', 'e4 b6', "Owen's Defense", 'Ouen himoyasi', 'Защита Оуэна'],
  ['B01', 'e4 d5', 'Scandinavian Defense', 'Skandinavcha himoya', 'Скандинавская защита'],
  ['B01', 'e4 d5 exd5 Qxd5', 'Scandinavian Defense: Mieses-Kotrc', 'Skandinavcha himoya: farzin bilan', 'Скандинавская защита'],
  ['B01', 'e4 d5 exd5 Nf6', 'Scandinavian Defense: Modern', 'Skandinavcha himoya: zamonaviy', 'Скандинавская защита: современный вариант'],
  ['B02', 'e4 Nf6', "Alekhine's Defense", 'Alexin himoyasi', 'Защита Алехина'],
  ['B03', 'e4 Nf6 e5 Nd5 d4 d6', "Alekhine's Defense: Modern", 'Alexin himoyasi', 'Защита Алехина'],
  ['B06', 'e4 g6', 'Modern Defense', 'Zamonaviy himoya', 'Современная защита'],
  ['B07', 'e4 d6', 'Pirc Defense', 'Pirs-Ufimsev himoyasi', 'Защита Пирца-Уфимцева'],
  ['B07', 'e4 d6 d4 Nf6 Nc3', 'Pirc Defense: Classical', 'Pirs-Ufimsev himoyasi', 'Защита Пирца-Уфимцева'],
  ['B09', 'e4 d6 d4 Nf6 Nc3 g6 f4', 'Pirc Defense: Austrian Attack', 'Pirs himoyasi: Avstriya hujumi', 'Защита Пирца-Уфимцева: австрийская атака'],
  ['B10', 'e4 c6', 'Caro-Kann Defense', 'Karo-Kann himoyasi', 'Защита Каро-Канн'],
  ['B12', 'e4 c6 d4 d5', 'Caro-Kann Defense', 'Karo-Kann himoyasi', 'Защита Каро-Канн'],
  ['B12', 'e4 c6 d4 d5 e5', 'Caro-Kann: Advance Variation', 'Karo-Kann: yopiq variant', 'Защита Каро-Канн: закрытый вариант'],
  ['B13', 'e4 c6 d4 d5 exd5 cxd5', 'Caro-Kann: Exchange Variation', 'Karo-Kann: almashuv varianti', 'Защита Каро-Канн: разменный вариант'],
  ['B14', 'e4 c6 d4 d5 exd5 cxd5 c4', 'Caro-Kann: Panov Attack', 'Karo-Kann: Panov hujumi', 'Защита Каро-Канн: атака Панова'],
  ['B15', 'e4 c6 d4 d5 Nc3', 'Caro-Kann: Classical', 'Karo-Kann: klassik', 'Защита Каро-Канн: классический'],
  ['B17', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7', 'Caro-Kann: Karpov Variation', 'Karo-Kann: Karpov varianti', 'Защита Каро-Канн: вариант Карпова'],
  ['B18', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'Caro-Kann: Classical Variation', 'Karo-Kann: klassik variant', 'Защита Каро-Канн: классический вариант'],

  // B20-B99: Sicilian Defense
  ['B20', 'e4 c5', 'Sicilian Defense', 'Sitsiliyacha himoya', 'Сицилианская защита'],
  ['B21', 'e4 c5 d4', 'Sicilian Defense: Smith-Morra Gambit', 'Sitsiliyacha: Smit-Morra gambiti', 'Сицилианская: гамбит Морра'],
  ['B21', 'e4 c5 f4', 'Sicilian Defense: Grand Prix Attack', 'Sitsiliyacha: Gran-Pri hujumi', 'Сицилианская: атака Гран-При'],
  ['B22', 'e4 c5 c3', 'Sicilian Defense: Alapin Variation', 'Sitsiliyacha: Alapin varianti', 'Сицилианская: вариант Алапина'],
  ['B23', 'e4 c5 Nc3', 'Sicilian Defense: Closed', 'Sitsiliyacha: yopiq variant', 'Сицилианская: закрытый вариант'],
  ['B27', 'e4 c5 Nf3', 'Sicilian Defense', 'Sitsiliyacha himoya', 'Сицилианская защита'],
  ['B30', 'e4 c5 Nf3 Nc6', 'Sicilian Defense: Old Sicilian', 'Sitsiliyacha: eski variant', 'Сицилианская защита'],
  ['B30', 'e4 c5 Nf3 Nc6 Bb5', 'Sicilian Defense: Rossolimo', 'Sitsiliyacha: Rossolimo varianti', 'Сицилианская: вариант Россолимо'],
  ['B32', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4', 'Sicilian Defense: Open', 'Sitsiliyacha: ochiq variant', 'Сицилианская: открытый вариант'],
  ['B33', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', 'Sicilian Defense: Sveshnikov', 'Sitsiliyacha: Sveshnikov varianti', 'Сицилианская: вариант Свешникова'],
  ['B35', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6', 'Sicilian Defense: Accelerated Dragon', 'Sitsiliyacha: tezlashtirilgan Ajdarho', 'Сицилианская: ускоренный дракон'],
  ['B40', 'e4 c5 Nf3 e6', 'Sicilian Defense: French Variation', 'Sitsiliyacha: fransuzcha variant', 'Сицилианская: французский вариант'],
  ['B42', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6', 'Sicilian Defense: Kan Variation', 'Sitsiliyacha: Kan varianti', 'Сицилианская: вариант Кана'],
  ['B44', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6', 'Sicilian Defense: Taimanov', 'Sitsiliyacha: Taymanov varianti', 'Сицилианская: вариант Тайманова'],
  ['B50', 'e4 c5 Nf3 d6', 'Sicilian Defense', 'Sitsiliyacha himoya', 'Сицилианская защита'],
  ['B51', 'e4 c5 Nf3 d6 Bb5+', 'Sicilian Defense: Moscow Variation', 'Sitsiliyacha: Moskva varianti', 'Сицилианская: московский вариант'],
  ['B54', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', 'Sicilian Defense: Open', 'Sitsiliyacha: ochiq variant', 'Сицилианская: открытый вариант'],
  ['B56', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3', 'Sicilian Defense: Classical', 'Sitsiliyacha: klassik', 'Сицилианская: классическая'],
  ['B70', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Sicilian Defense: Dragon', 'Sitsiliyacha: Ajdarho varianti', 'Сицилианская: вариант дракона'],
  ['B80', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6', 'Sicilian Defense: Scheveningen', 'Sitsiliyacha: Sheveningen', 'Сицилианская: схевенингенский вариант'],
  ['B90', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Sicilian Defense: Najdorf', 'Sitsiliyacha: Naydorf varianti', 'Сицилианская: вариант Найдорфа'],

  // C00-C19: French Defense
  ['C00', 'e4 e6', 'French Defense', 'Fransuzcha himoya', 'Французская защита'],
  ['C01', 'e4 e6 d4 d5 exd5 exd5', 'French Defense: Exchange', 'Fransuzcha himoya: almashuv', 'Французская защита: разменный'],
  ['C02', 'e4 e6 d4 d5 e5', 'French Defense: Advance', 'Fransuzcha himoya: yopiq', 'Французская защита: закрытый'],
  ['C03', 'e4 e6 d4 d5 Nd2', 'French Defense: Tarrasch', 'Fransuzcha himoya: Tarrash', 'Французская защита: вариант Тарраша'],
  ['C10', 'e4 e6 d4 d5 Nc3', 'French Defense: Classical', 'Fransuzcha himoya', 'Французская защита'],
  ['C11', 'e4 e6 d4 d5 Nc3 Nf6', 'French Defense: Classical', 'Fransuzcha himoya: klassik', 'Французская защита: классический'],
  ['C15', 'e4 e6 d4 d5 Nc3 Bb4', 'French Defense: Winawer', 'Fransuzcha himoya: Vinaver', 'Французская защита: вариант Винавера'],

  // C20-C99: Open games (1.e4 e5)
  ['C20', 'e4 e5', "King's Pawn Game", 'Shoh piyodasi debyuti', 'Открытый дебют'],
  ['C21', 'e4 e5 d4', 'Center Game', 'Markaziy debyut', 'Центральный дебют'],
  ['C21', 'e4 e5 d4 exd4 c3', 'Danish Gambit', 'Daniya gambiti', 'Северный гамбит'],
  ['C23', 'e4 e5 Bc4', "Bishop's Opening", 'Fil debyuti', 'Дебют слона'],
  ['C25', 'e4 e5 Nc3', 'Vienna Game', 'Vena partiyasi', 'Венская партия'],
  ['C26', 'e4 e5 Nc3 Nf6', 'Vienna Game: Falkbeer', 'Vena partiyasi: Falkbeer', 'Венская партия'],
  ['C29', 'e4 e5 Nc3 Nf6 f4', 'Vienna Gambit', 'Vena gambiti', 'Венский гамбит'],
  ['C30', 'e4 e5 f4', "King's Gambit", 'Shoh gambiti', 'Королевский гамбит'],
  ['C33', 'e4 e5 f4 exf4', "King's Gambit Accepted", 'Qabul qilingan Shoh gambiti', 'Принятый королевский гамбит'],
  ['C40', 'e4 e5 Nf3', "King's Knight Opening", 'Shoh oti debyuti', 'Дебют королевского коня'],
  ['C41', 'e4 e5 Nf3 d6', 'Philidor Defense', 'Filidor himoyasi', 'Защита Филидора'],
  ['C42', 'e4 e5 Nf3 Nf6', "Petrov's Defense", 'Rus partiyasi (Petrov)', 'Русская партия'],
  ['C43', 'e4 e5 Nf3 Nf6 d4', "Petrov's Defense: Modern", 'Rus partiyasi: zamonaviy', 'Русская партия: современный'],
  ['C44', 'e4 e5 Nf3 Nc6', 'Open Game', 'Ochiq partiya', 'Открытый дебют'],
  ['C44', 'e4 e5 Nf3 Nc6 c3', 'Ponziani Opening', 'Ponsiani debyuti', 'Дебют Понциани'],
  ['C45', 'e4 e5 Nf3 Nc6 d4', 'Scotch Game', 'Shotlandcha partiya', 'Шотландская партия'],
  ['C45', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4', 'Scotch Game: Classical', 'Shotlandcha partiya', 'Шотландская партия'],
  ['C46', 'e4 e5 Nf3 Nc6 Nc3', 'Three Knights Game', 'Uch ot debyuti', 'Дебют трёх коней'],
  ['C47', 'e4 e5 Nf3 Nc6 Nc3 Nf6', 'Four Knights Game', 'To‘rt ot debyuti', 'Дебют четырёх коней'],
  ['C50', 'e4 e5 Nf3 Nc6 Bc4', 'Italian Game', 'Italyancha partiya', 'Итальянская партия'],
  ['C50', 'e4 e5 Nf3 Nc6 Bc4 Be7', 'Hungarian Defense', 'Vengercha himoya', 'Венгерская защита'],
  ['C50', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'Giuoco Piano', 'Sokin italyancha (Giuoco Piano)', 'Итальянская партия: тихая игра'],
  ['C51', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'Evans Gambit', 'Evans gambiti', 'Гамбит Эванса'],
  ['C53', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'Giuoco Piano: Classical', 'Italyancha partiya: klassik', 'Итальянская партия: классическая'],
  ['C54', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3', 'Giuoco Pianissimo', 'Giuoco Pianissimo', 'Тишайшая итальянка'],
  ['C55', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 'Two Knights Defense', 'Ikki ot himoyasi', 'Защита двух коней'],
  ['C57', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5', 'Two Knights: Knight Attack', 'Ikki ot: Ng5 hujumi', 'Защита двух коней: атака Ng5'],
  ['C57', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7', 'Fried Liver Attack', 'Fried Liver hujumi', 'Атака жареной печени'],
  ['C60', 'e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez', 'Ispancha partiya', 'Испанская партия'],
  ['C65', 'e4 e5 Nf3 Nc6 Bb5 Nf6', 'Ruy Lopez: Berlin Defense', 'Ispancha partiya: Berlin himoyasi', 'Испанская партия: берлинская защита'],
  ['C68', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6', 'Ruy Lopez: Exchange', 'Ispancha partiya: almashuv', 'Испанская партия: разменный вариант'],
  ['C70', 'e4 e5 Nf3 Nc6 Bb5 a6', 'Ruy Lopez: Morphy Defense', 'Ispancha partiya: Morfi himoyasi', 'Испанская партия: защита Морфи'],
  ['C78', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6', 'Ruy Lopez: Closed', 'Ispancha partiya: yopiq', 'Испанская партия'],
  ['C80', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4', 'Ruy Lopez: Open', 'Ispancha partiya: ochiq', 'Испанская партия: открытый вариант'],
  ['C84', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'Ruy Lopez: Closed', 'Ispancha partiya: yopiq', 'Испанская партия: закрытый вариант'],
  ['C89', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5', 'Ruy Lopez: Marshall Attack', 'Ispancha partiya: Marshall hujumi', 'Испанская партия: контратака Маршалла'],

  // D00-D99: Closed & Semi-Closed (Queen's Gambit, Slav, London, Grünfeld)
  ['D00', 'd4 d5', "Queen's Pawn Game", 'Farzin piyodasi debyuti', 'Дебют ферзевой пешки'],
  ['D00', 'd4 d5 Bf4', 'London System', 'London tizimi', 'Лондонская система'],
  ['D02', 'd4 d5 Nf3', "Queen's Pawn Game", 'Farzin piyodasi debyuti', 'Дебют ферзевой пешки'],
  ['D02', 'd4 d5 Nf3 Nf6 Bf4', 'London System', 'London tizimi', 'Лондонская система'],
  ['D05', 'd4 d5 Nf3 Nf6 e3', 'Colle System', 'Kolle tizimi', 'Система Колле'],
  ['D06', 'd4 d5 c4', "Queen's Gambit", 'Farzin gambiti', 'Ферзевый гамбит'],
  ['D07', 'd4 d5 c4 Nc6', 'Chigorin Defense', 'Chigorin himoyasi', 'Защита Чигорина'],
  ['D08', 'd4 d5 c4 e5', 'Albin Countergambit', 'Albin kontrgambiti', 'Контргамбит Альбина'],
  ['D10', 'd4 d5 c4 c6', 'Slav Defense', 'Slavyancha himoya', 'Славянская защита'],
  ['D12', 'd4 d5 c4 c6 Nf3 Nf6 e3 Bf5', 'Slav Defense: Quiet', 'Slavyancha himoya', 'Славянская защита'],
  ['D13', 'd4 d5 c4 c6 Nf3 Nf6 cxd5 cxd5', 'Slav Defense: Exchange', 'Slavyancha himoya: almashuv', 'Славянская защита: разменный'],
  ['D15', 'd4 d5 c4 c6 Nf3 Nf6 Nc3', 'Slav Defense: Classical', 'Slavyancha himoya: klassik', 'Славянская защита'],
  ['D20', 'd4 d5 c4 dxc4', "Queen's Gambit Accepted", 'Qabul qilingan Farzin gambiti', 'Принятый ферзевый гамбит'],
  ['D30', 'd4 d5 c4 e6', "Queen's Gambit Declined", 'Rad etilgan Farzin gambiti', 'Отказанный ферзевый гамбит'],
  ['D31', 'd4 d5 c4 e6 Nc3', "Queen's Gambit Declined", 'Rad etilgan Farzin gambiti', 'Отказанный ферзевый гамбит'],
  ['D32', 'd4 d5 c4 e6 Nc3 c5', 'Tarrasch Defense', 'Tarrash himoyasi', 'Защита Тарраша'],
  ['D35', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5', 'QGD: Exchange Variation', 'Farzin gambiti: almashuv', 'Ферзевый гамбит: разменный'],
  ['D37', 'd4 d5 c4 e6 Nc3 Nf6 Nf3', "Queen's Gambit Declined", 'Rad etilgan Farzin gambiti', 'Отказанный ферзевый гамбит'],
  ['D43', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6', 'Semi-Slav Defense', 'Yarim slavyancha himoya', 'Полуславянская защита'],
  ['D43', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6', 'Semi-Slav Defense', 'Yarim slavyancha himoya', 'Полуславянская защита'],
  ['D80', 'd4 Nf6 c4 g6 Nc3 d5', 'Grünfeld Defense', 'Gryunfeld himoyasi', 'Защита Грюнфельда'],
  ['D85', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4', 'Grünfeld Defense: Exchange', 'Gryunfeld: almashuv', 'Защита Грюнфельда: разменный'],

  // E00-E99: Indian Defenses & Catalan
  ['E00', 'd4 Nf6 c4 e6', 'East Indian / Catalan', 'Hindcha himoya', 'Индийская защита'],
  ['E01', 'd4 Nf6 c4 e6 g3 d5', 'Catalan Opening', 'Kataloncha boshlanish', 'Каталонское начало'],
  ['E06', 'd4 Nf6 c4 e6 g3 d5 Bg2', 'Catalan Opening: Closed', 'Kataloncha boshlanish', 'Каталонское начало'],
  ['E11', 'd4 Nf6 c4 e6 Nf3 Bb4+', 'Bogo-Indian Defense', 'Bogolyubov himoyasi', 'Защита Боголюбова'],
  ['E12', 'd4 Nf6 c4 e6 Nf3 b6', "Queen's Indian Defense", 'Yangi hindcha himoya', 'Новоиндийская защита'],
  ['E20', 'd4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian Defense', 'Nimsovich himoyasi', 'Защита Нимцовича'],
  ['E32', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2', 'Nimzo-Indian: Classical', 'Nimsovich himoyasi: klassik', 'Защита Нимцовича: классическая'],
  ['E46', 'd4 Nf6 c4 e6 Nc3 Bb4 e3', 'Nimzo-Indian: Rubinstein', 'Nimsovich himoyasi: Rubinshteyn', 'Защита Нимцовича: система Рубинштейна'],
  ['E60', 'd4 Nf6 c4 g6', "King's Indian Defense", 'Qadimgi hindcha himoya', 'Староиндийская защита'],
  ['E61', 'd4 Nf6 c4 g6 Nc3', "King's Indian Defense", 'Qadimgi hindcha himoya', 'Староиндийская защита'],
  ['E62', 'd4 Nf6 c4 g6 Nc3 Bg7 Nf3 d6 g3', "King's Indian: Fianchetto", 'Qadimgi hindcha: fianketto', 'Староиндийская: фианкетто'],
  ['E70', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', "King's Indian Defense", 'Qadimgi hindcha himoya', 'Староиндийская защита'],
  ['E76', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4', "King's Indian: Four Pawns", 'Qadimgi hindcha: to‘rt piyoda', 'Староиндийская: атака четырёх пешек'],
  ['E80', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3', "King's Indian: Sämisch", 'Qadimgi hindcha: Zemish', 'Староиндийская: система Земиша'],
  ['E90', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O', "King's Indian: Classical", 'Qadimgi hindcha: klassik', 'Староиндийская: классическая'],
];

export const OPENINGS: OpeningEntry[] = RAW_OPENINGS.map(([eco, line, en, uz, ru]) => ({
  eco,
  moves: line.split(' ').map(normalizeSan),
  name: { en, uz, ru },
}));

// Index by exact normalized space-joined move string for O(k) longest-prefix lookup
const OPENING_INDEX = new Map<string, OpeningEntry>();
let MAX_OPENING_PLIES = 0;

for (const entry of OPENINGS) {
  const key = entry.moves.join(' ');
  if (!OPENING_INDEX.has(key)) {
    OPENING_INDEX.set(key, entry);
  }
  if (entry.moves.length > MAX_OPENING_PLIES) {
    MAX_OPENING_PLIES = entry.moves.length;
  }
}

export function detectOpening(sans: readonly string[]): OpeningMatch | null {
  if (!sans || sans.length === 0) return null;
  const limit = Math.min(sans.length, MAX_OPENING_PLIES);
  const normalized: string[] = [];
  for (let i = 0; i < limit; i++) {
    normalized.push(normalizeSan(sans[i]));
  }
  for (let len = limit; len >= 1; len--) {
    const key = normalized.slice(0, len).join(' ');
    const found = OPENING_INDEX.get(key);
    if (found) {
      return {
        eco: found.eco,
        name: found.name,
        plyCount: len,
      };
    }
  }
  return null;
}

export function getOpeningName(opening: OpeningMatch | null, lang: OpeningLang): string {
  if (!opening) return '';
  return opening.name[lang] ?? opening.name.en;
}
