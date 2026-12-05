/**
 * Curated collections for Explorar. Static (zero network to show them) and
 * public domain in Brazil — every author died more than 70 years ago, and
 * foreign works come in old translations that are public domain too.
 *
 * Each book pins the copy it opens (`src`, "source:id"), checked to download
 * as the whole book: searching by a Portuguese title missed the English
 * editions, and Wikisource keeps many novels split into chapter pages that
 * a title search skips.
 */
import type { CatalogSource } from "./catalog-shared";

export interface CollectionBook {
  title: string;
  author: string;
  /** Rough reading time, minutes. */
  minutes?: number;
  /** The copy this book opens: "source:id". */
  src: string;
  /** Language of that copy. */
  lang: "pt" | "en";
}

export interface Collection {
  id: string;
  title: string;
  subtitle: string;
  icon:
    | "landmark"
    | "moon"
    | "heart"
    | "search"
    | "feather"
    | "map"
    | "ghost"
    | "crown"
    | "snowflake"
    | "rocket"
    | "lightbulb"
    | "coffee";
  bg: string;
  ink: string;
  books: CollectionBook[];
}

export const COLLECTIONS: Collection[] = [
  {
    id: "classicos-brasileiros",
    title: "Clássicos brasileiros",
    subtitle: "todos grátis",
    icon: "landmark",
    bg: "var(--peach)",
    ink: "#9a3b1c",
    books: [
      {
        title: "Dom Casmurro",
        author: "Machado de Assis",
        minutes: 250,
        src: "gutenberg:55752",
        lang: "pt",
      },
      {
        title: "Memórias Póstumas de Brás Cubas",
        author: "Machado de Assis",
        minutes: 300,
        src: "gutenberg:54829",
        lang: "pt",
      },
      {
        title: "O Cortiço",
        author: "Aluísio Azevedo",
        minutes: 380,
        src: "gutenberg:69187",
        lang: "pt",
      },
      {
        title: "Iracema",
        author: "José de Alencar",
        minutes: 125,
        src: "gutenberg:67740",
        lang: "pt",
      },
      {
        title: "O Alienista",
        author: "Machado de Assis",
        minutes: 100,
        src: "wikisource:O Alienista",
        lang: "pt",
      },
      {
        title: "Triste Fim de Policarpo Quaresma",
        author: "Lima Barreto",
        minutes: 340,
        src: "wikisource:Triste Fim de Policarpo Quaresma",
        lang: "pt",
      },
      {
        title: "Senhora",
        author: "José de Alencar",
        minutes: 270,
        src: "wikisource:Senhora",
        lang: "pt",
      },
      {
        title: "A Moreninha",
        author: "Joaquim Manuel de Macedo",
        minutes: 195,
        src: "wikisource:A Moreninha (1860)",
        lang: "pt",
      },
      {
        title: "Quincas Borba",
        author: "Machado de Assis",
        minutes: 330,
        src: "gutenberg:55682",
        lang: "pt",
      },
      {
        title: "O Guarani",
        author: "José de Alencar",
        minutes: 560,
        src: "wikisource:O Guarani",
        lang: "pt",
      },
      {
        title: "O Ateneu",
        author: "Raul Pompeia",
        minutes: 290,
        src: "gutenberg:68541",
        lang: "pt",
      },
      {
        title: "Lucíola",
        author: "José de Alencar",
        minutes: 200,
        src: "wikisource:Lucíola",
        lang: "pt",
      },
      {
        title: "Inocência",
        author: "Visconde de Taunay",
        minutes: 230,
        src: "gutenberg:68635",
        lang: "pt",
      },
      {
        title: "A Escrava Isaura",
        author: "Bernardo Guimarães",
        minutes: 260,
        src: "gutenberg:74475",
        lang: "pt",
      },
      {
        title: "Memórias de um Sargento de Milícias",
        author: "Manuel Antônio de Almeida",
        minutes: 250,
        src: "wikisource:Memórias de um Sargento de Milícias",
        lang: "pt",
      },
      {
        title: "O Mulato",
        author: "Aluísio Azevedo",
        minutes: 420,
        src: "wikisource:O Mulato (edição posterior)",
        lang: "pt",
      },
      {
        title: "Esaú e Jacó",
        author: "Machado de Assis",
        minutes: 320,
        src: "gutenberg:56737",
        lang: "pt",
      },
      {
        title: "Memorial de Aires",
        author: "Machado de Assis",
        minutes: 230,
        src: "wikisource:Memorial de Aires",
        lang: "pt",
      },
      {
        title: "Helena",
        author: "Machado de Assis",
        minutes: 250,
        src: "gutenberg:67162",
        lang: "pt",
      },
      {
        title: "A Mão e a Luva",
        author: "Machado de Assis",
        minutes: 180,
        src: "gutenberg:53101",
        lang: "pt",
      },
      {
        title: "Noite na Taverna",
        author: "Álvares de Azevedo",
        minutes: 70,
        src: "wikisource:Noite na Taverna",
        lang: "pt",
      },
      {
        title: "Recordações do Escrivão Isaías Caminha",
        author: "Lima Barreto",
        minutes: 300,
        src: "wikisource:Recordações do Escrivão Isaías Caminha",
        lang: "pt",
      },
      {
        title: "Casa de Pensão",
        author: "Aluísio Azevedo",
        minutes: 380,
        src: "wikisource:Casa de Pensão",
        lang: "pt",
      },
      {
        title: "Ubirajara",
        author: "José de Alencar",
        minutes: 140,
        src: "gutenberg:38496",
        lang: "pt",
      },
    ],
  },
  {
    id: "uma-noite",
    title: "Para ler em uma noite",
    subtitle: "até 2 horas",
    icon: "moon",
    bg: "var(--sky)",
    ink: "#1d4fa8",
    books: [
      {
        title: "O Alienista",
        author: "Machado de Assis",
        minutes: 100,
        src: "wikisource:O Alienista",
        lang: "pt",
      },
      {
        title: "A Metamorfose",
        author: "Franz Kafka",
        minutes: 110,
        src: "gutenberg:5200",
        lang: "en",
      },
      {
        title: "Noite na Taverna",
        author: "Álvares de Azevedo",
        minutes: 70,
        src: "wikisource:Noite na Taverna",
        lang: "pt",
      },
      {
        title: "Um Conto de Natal",
        author: "Charles Dickens",
        minutes: 110,
        src: "gutenberg:46",
        lang: "en",
      },
      {
        title: "O Médico e o Monstro",
        author: "Robert Louis Stevenson",
        minutes: 120,
        src: "gutenberg:42",
        lang: "en",
      },
      {
        title: "Bartleby, o Escrivão",
        author: "Herman Melville",
        minutes: 60,
        src: "gutenberg:11231",
        lang: "en",
      },
      {
        title: "A Queda da Casa de Usher",
        author: "Edgar Allan Poe",
        minutes: 40,
        src: "gutenberg:932",
        lang: "en",
      },
      {
        title: "Carmilla",
        author: "Sheridan Le Fanu",
        minutes: 120,
        src: "gutenberg:10007",
        lang: "en",
      },
      {
        title: "A Volta do Parafuso",
        author: "Henry James",
        minutes: 120,
        src: "gutenberg:209",
        lang: "en",
      },
      {
        title: "Iracema",
        author: "José de Alencar",
        minutes: 125,
        src: "gutenberg:67740",
        lang: "pt",
      },
    ],
  },
  {
    id: "romances",
    title: "Romances que marcaram",
    subtitle: "amor, ciúme e escolhas",
    icon: "heart",
    bg: "var(--rose)",
    ink: "#9a1f45",
    books: [
      {
        title: "Orgulho e Preconceito",
        author: "Jane Austen",
        minutes: 450,
        src: "gutenberg:1342",
        lang: "en",
      },
      {
        title: "Dom Casmurro",
        author: "Machado de Assis",
        minutes: 250,
        src: "gutenberg:55752",
        lang: "pt",
      },
      {
        title: "Jane Eyre",
        author: "Charlotte Brontë",
        minutes: 720,
        src: "gutenberg:1260",
        lang: "en",
      },
      {
        title: "O Morro dos Ventos Uivantes",
        author: "Emily Brontë",
        minutes: 600,
        src: "gutenberg:768",
        lang: "en",
      },
      {
        title: "Madame Bovary",
        author: "Gustave Flaubert",
        minutes: 620,
        src: "gutenberg:2413",
        lang: "en",
      },
      {
        title: "Anna Kariênina",
        author: "Liev Tolstói",
        minutes: 1500,
        src: "gutenberg:1399",
        lang: "en",
      },
      {
        title: "O Grande Gatsby",
        author: "F. Scott Fitzgerald",
        minutes: 200,
        src: "gutenberg:64317",
        lang: "en",
      },
      {
        title: "Senhora",
        author: "José de Alencar",
        minutes: 270,
        src: "wikisource:Senhora",
        lang: "pt",
      },
      {
        title: "Razão e Sensibilidade",
        author: "Jane Austen",
        minutes: 480,
        src: "gutenberg:161",
        lang: "en",
      },
      { title: "Persuasão", author: "Jane Austen", minutes: 360, src: "gutenberg:105", lang: "en" },
    ],
  },
  {
    id: "misterio",
    title: "Mistério e suspense",
    subtitle: "para não largar",
    icon: "search",
    bg: "var(--lilac)",
    ink: "#3b2fa8",
    books: [
      {
        title: "As Aventuras de Sherlock Holmes",
        author: "Arthur Conan Doyle",
        minutes: 520,
        src: "gutenberg:1661",
        lang: "en",
      },
      {
        title: "O Cão dos Baskerville",
        author: "Arthur Conan Doyle",
        minutes: 300,
        src: "gutenberg:2852",
        lang: "en",
      },
      {
        title: "Um Estudo em Vermelho",
        author: "Arthur Conan Doyle",
        minutes: 230,
        src: "gutenberg:244",
        lang: "en",
      },
      {
        title: "O Signo dos Quatro",
        author: "Arthur Conan Doyle",
        minutes: 220,
        src: "gutenberg:2097",
        lang: "en",
      },
      {
        title: "O Mistério do Quarto Amarelo",
        author: "Gaston Leroux",
        minutes: 380,
        src: "gutenberg:1685",
        lang: "en",
      },
      { title: "Drácula", author: "Bram Stoker", minutes: 900, src: "gutenberg:345", lang: "en" },
      {
        title: "Frankenstein",
        author: "Mary Shelley",
        minutes: 420,
        src: "gutenberg:84",
        lang: "en",
      },
      {
        title: "O Fantasma da Ópera",
        author: "Gaston Leroux",
        minutes: 520,
        src: "gutenberg:175",
        lang: "en",
      },
    ],
  },
  {
    id: "poesia",
    title: "Poesia",
    subtitle: "em língua portuguesa",
    icon: "feather",
    bg: "var(--mint)",
    ink: "#1f6b46",
    books: [
      {
        title: "Os Lusíadas",
        author: "Luís de Camões",
        minutes: 600,
        src: "gutenberg:3333",
        lang: "pt",
      },
      {
        title: "Eu",
        author: "Augusto dos Anjos",
        minutes: 120,
        src: "wikisource:Eu (Augusto dos Anjos, 1912)",
        lang: "pt",
      },
      {
        title: "Espumas Flutuantes",
        author: "Castro Alves",
        minutes: 150,
        src: "wikisource:Espumas Flutuantes (1913)",
        lang: "pt",
      },
      {
        title: "Lira dos Vinte Anos",
        author: "Álvares de Azevedo",
        minutes: 200,
        src: "archive:lira-dos-vinte-anos",
        lang: "pt",
      },
      {
        title: "Mensagem",
        author: "Fernando Pessoa",
        minutes: 60,
        src: "wikisource:Mensagem (Fernando Pessoa)",
        lang: "pt",
      },
      {
        title: "Sonetos",
        author: "Antero de Quental",
        minutes: 120,
        src: "gutenberg:19046",
        lang: "pt",
      },
    ],
  },
  {
    id: "aventura",
    title: "Grandes aventuras",
    subtitle: "mundo afora",
    icon: "map",
    bg: "var(--butter)",
    ink: "#7a5a00",
    books: [
      {
        title: "Dom Quixote",
        author: "Miguel de Cervantes",
        minutes: 1800,
        src: "wikisource:Dom Quixote",
        lang: "pt",
      },
      {
        title: "A Ilha do Tesouro",
        author: "Robert Louis Stevenson",
        minutes: 360,
        src: "gutenberg:120",
        lang: "en",
      },
      {
        title: "A Volta ao Mundo em 80 Dias",
        author: "Júlio Verne",
        minutes: 360,
        src: "gutenberg:103",
        lang: "en",
      },
      {
        title: "Vinte Mil Léguas Submarinas",
        author: "Júlio Verne",
        minutes: 700,
        src: "gutenberg:164",
        lang: "en",
      },
      {
        title: "O Conde de Monte Cristo",
        author: "Alexandre Dumas",
        minutes: 2400,
        src: "gutenberg:1184",
        lang: "en",
      },
      {
        title: "Os Três Mosqueteiros",
        author: "Alexandre Dumas",
        minutes: 1100,
        src: "gutenberg:1257",
        lang: "en",
      },
      {
        title: "Moby Dick",
        author: "Herman Melville",
        minutes: 1250,
        src: "gutenberg:2701",
        lang: "en",
      },
      {
        title: "Robinson Crusoé",
        author: "Daniel Defoe",
        minutes: 680,
        src: "gutenberg:521",
        lang: "en",
      },
      {
        title: "O Chamado da Floresta",
        author: "Jack London",
        minutes: 180,
        src: "gutenberg:215",
        lang: "en",
      },
      {
        title: "Alice no País das Maravilhas",
        author: "Lewis Carroll",
        minutes: 150,
        src: "gutenberg:11",
        lang: "en",
      },
    ],
  },
  {
    id: "classicos-portugueses",
    title: "Clássicos portugueses",
    subtitle: "de Camões a Eça",
    icon: "crown",
    bg: "var(--sky)",
    ink: "#1d4fa8",
    books: [
      {
        title: "Os Maias",
        author: "Eça de Queirós",
        minutes: 1000,
        src: "gutenberg:40409",
        lang: "pt",
      },
      {
        title: "O Crime do Padre Amaro",
        author: "Eça de Queirós",
        minutes: 700,
        src: "gutenberg:31971",
        lang: "pt",
      },
      {
        title: "O Primo Basílio",
        author: "Eça de Queirós",
        minutes: 650,
        src: "archive:oprimobaslioes00queiuoft",
        lang: "pt",
      },
      {
        title: "A Cidade e as Serras",
        author: "Eça de Queirós",
        minutes: 380,
        src: "gutenberg:18220",
        lang: "pt",
      },
      {
        title: "A Relíquia",
        author: "Eça de Queirós",
        minutes: 400,
        src: "gutenberg:17515",
        lang: "pt",
      },
      {
        title: "O Mandarim",
        author: "Eça de Queirós",
        minutes: 90,
        src: "gutenberg:16384",
        lang: "pt",
      },
      {
        title: "Amor de Perdição",
        author: "Camilo Castelo Branco",
        minutes: 300,
        src: "gutenberg:16425",
        lang: "pt",
      },
      {
        title: "Viagens na Minha Terra",
        author: "Almeida Garrett",
        minutes: 420,
        src: "gutenberg:24401",
        lang: "pt",
      },
      {
        title: "Frei Luís de Sousa",
        author: "Almeida Garrett",
        minutes: 120,
        src: "gutenberg:17591",
        lang: "pt",
      },
      {
        title: "Eurico, o Presbítero",
        author: "Alexandre Herculano",
        minutes: 330,
        src: "archive:eurico-o-presbitero",
        lang: "pt",
      },
      {
        title: "As Pupilas do Senhor Reitor",
        author: "Júlio Dinis",
        minutes: 480,
        src: "wikisource:As Pupilas do Senhor Reitor",
        lang: "pt",
      },
      {
        title: "A Morgadinha dos Canaviais",
        author: "Júlio Dinis",
        minutes: 520,
        src: "gutenberg:29120",
        lang: "pt",
      },
      {
        title: "Os Lusíadas",
        author: "Luís de Camões",
        minutes: 600,
        src: "gutenberg:3333",
        lang: "pt",
      },
    ],
  },
  {
    id: "grandes-russos",
    title: "Grandes russos",
    subtitle: "edições em inglês",
    icon: "snowflake",
    bg: "var(--lilac)",
    ink: "#3b2fa8",
    books: [
      {
        title: "Crime e Castigo",
        author: "Fiódor Dostoiévski",
        minutes: 1100,
        src: "gutenberg:2554",
        lang: "en",
      },
      {
        title: "Os Irmãos Karamázov",
        author: "Fiódor Dostoiévski",
        minutes: 1700,
        src: "gutenberg:28054",
        lang: "en",
      },
      {
        title: "Memórias do Subsolo",
        author: "Fiódor Dostoiévski",
        minutes: 220,
        src: "gutenberg:600",
        lang: "en",
      },
      {
        title: "O Idiota",
        author: "Fiódor Dostoiévski",
        minutes: 1150,
        src: "gutenberg:2638",
        lang: "en",
      },
      {
        title: "Anna Kariênina",
        author: "Liev Tolstói",
        minutes: 1500,
        src: "gutenberg:1399",
        lang: "en",
      },
      {
        title: "Guerra e Paz",
        author: "Liev Tolstói",
        minutes: 2900,
        src: "gutenberg:2600",
        lang: "en",
      },
      {
        title: "Almas Mortas",
        author: "Nikolai Gógol",
        minutes: 900,
        src: "gutenberg:1081",
        lang: "en",
      },
      {
        title: "Pais e Filhos",
        author: "Ivan Turguêniev",
        minutes: 450,
        src: "gutenberg:47935",
        lang: "en",
      },
    ],
  },
  {
    id: "terror",
    title: "Terror e o sobrenatural",
    subtitle: "de arrepiar",
    icon: "ghost",
    bg: "var(--rose)",
    ink: "#9a1f45",
    books: [
      { title: "Drácula", author: "Bram Stoker", minutes: 900, src: "gutenberg:345", lang: "en" },
      {
        title: "Frankenstein",
        author: "Mary Shelley",
        minutes: 420,
        src: "gutenberg:84",
        lang: "en",
      },
      {
        title: "O Médico e o Monstro",
        author: "Robert Louis Stevenson",
        minutes: 120,
        src: "gutenberg:42",
        lang: "en",
      },
      {
        title: "O Retrato de Dorian Gray",
        author: "Oscar Wilde",
        minutes: 420,
        src: "gutenberg:174",
        lang: "en",
      },
      {
        title: "A Volta do Parafuso",
        author: "Henry James",
        minutes: 120,
        src: "gutenberg:209",
        lang: "en",
      },
      {
        title: "Carmilla",
        author: "Sheridan Le Fanu",
        minutes: 120,
        src: "gutenberg:10007",
        lang: "en",
      },
      {
        title: "A Queda da Casa de Usher",
        author: "Edgar Allan Poe",
        minutes: 40,
        src: "gutenberg:932",
        lang: "en",
      },
      {
        title: "Noite na Taverna",
        author: "Álvares de Azevedo",
        minutes: 70,
        src: "wikisource:Noite na Taverna",
        lang: "pt",
      },
      {
        title: "O Fantasma da Ópera",
        author: "Gaston Leroux",
        minutes: 520,
        src: "gutenberg:175",
        lang: "en",
      },
    ],
  },
  {
    id: "ficcao-cientifica",
    title: "Ficção científica pioneira",
    subtitle: "o futuro, visto do passado",
    icon: "rocket",
    bg: "var(--mint)",
    ink: "#1f6b46",
    books: [
      {
        title: "A Máquina do Tempo",
        author: "H. G. Wells",
        minutes: 180,
        src: "gutenberg:35",
        lang: "en",
      },
      {
        title: "A Guerra dos Mundos",
        author: "H. G. Wells",
        minutes: 330,
        src: "gutenberg:36",
        lang: "en",
      },
      {
        title: "O Homem Invisível",
        author: "H. G. Wells",
        minutes: 300,
        src: "gutenberg:5230",
        lang: "en",
      },
      {
        title: "Viagem ao Centro da Terra",
        author: "Júlio Verne",
        minutes: 440,
        src: "gutenberg:18857",
        lang: "en",
      },
      {
        title: "Da Terra à Lua",
        author: "Júlio Verne",
        minutes: 330,
        src: "gutenberg:28341",
        lang: "pt",
      },
      {
        title: "Robur, o Conquistador",
        author: "Júlio Verne",
        minutes: 380,
        src: "gutenberg:62101",
        lang: "pt",
      },
      {
        title: "Vinte Mil Léguas Submarinas",
        author: "Júlio Verne",
        minutes: 700,
        src: "gutenberg:164",
        lang: "en",
      },
      {
        title: "Frankenstein",
        author: "Mary Shelley",
        minutes: 420,
        src: "gutenberg:84",
        lang: "en",
      },
    ],
  },
  {
    id: "filosofia",
    title: "Filosofia e ideias",
    subtitle: "para pensar devagar",
    icon: "lightbulb",
    bg: "var(--butter)",
    ink: "#7a5a00",
    books: [
      {
        title: "Meditações",
        author: "Marco Aurélio",
        minutes: 300,
        src: "gutenberg:2680",
        lang: "en",
      },
      {
        title: "Apologia de Sócrates",
        author: "Platão",
        minutes: 60,
        src: "gutenberg:1656",
        lang: "en",
      },
      {
        title: "Assim Falou Zaratustra",
        author: "Friedrich Nietzsche",
        minutes: 600,
        src: "gutenberg:1998",
        lang: "en",
      },
      {
        title: "O Príncipe",
        author: "Nicolau Maquiavel",
        minutes: 200,
        src: "gutenberg:1232",
        lang: "en",
      },
      { title: "Utopia", author: "Thomas More", minutes: 250, src: "gutenberg:2130", lang: "en" },
      {
        title: "Discurso do Método",
        author: "René Descartes",
        minutes: 120,
        src: "gutenberg:59",
        lang: "en",
      },
      {
        title: "Elogio da Loucura",
        author: "Erasmo de Roterdã",
        minutes: 250,
        src: "gutenberg:9371",
        lang: "en",
      },
      { title: "Cândido", author: "Voltaire", minutes: 200, src: "gutenberg:19942", lang: "en" },
      {
        title: "Walden",
        author: "Henry David Thoreau",
        minutes: 650,
        src: "gutenberg:205",
        lang: "en",
      },
    ],
  },
  {
    id: "contos",
    title: "Contos brasileiros",
    subtitle: "um por café",
    icon: "coffee",
    bg: "var(--peach)",
    ink: "#9a3b1c",
    books: [
      {
        title: "Papéis Avulsos",
        author: "Machado de Assis",
        minutes: 300,
        src: "gutenberg:57001",
        lang: "pt",
      },
      {
        title: "Várias Histórias",
        author: "Machado de Assis",
        minutes: 280,
        src: "archive:varias-historias",
        lang: "pt",
      },
      {
        title: "Histórias sem Data",
        author: "Machado de Assis",
        minutes: 280,
        src: "gutenberg:33056",
        lang: "pt",
      },
      {
        title: "Contos Fluminenses",
        author: "Machado de Assis",
        minutes: 350,
        src: "archive:contos-fluminenses_202503",
        lang: "pt",
      },
      {
        title: "Urupês",
        author: "Monteiro Lobato",
        minutes: 200,
        src: "wikisource:Urupês (3ª edição)",
        lang: "pt",
      },
      {
        title: "Contos Gauchescos",
        author: "Simões Lopes Neto",
        minutes: 190,
        src: "wikisource:Contos gauchescos (1912)",
        lang: "pt",
      },
      {
        title: "A Alma Encantadora das Ruas",
        author: "João do Rio",
        minutes: 380,
        src: "wikisource:A Alma Encantadora das Ruas",
        lang: "pt",
      },
      {
        title: "Cinco Minutos",
        author: "José de Alencar",
        minutes: 60,
        src: "gutenberg:44540",
        lang: "pt",
      },
    ],
  },
];

export function collectionById(id: string | undefined | null): Collection | undefined {
  return COLLECTIONS.find((c) => c.id === id);
}

/** The pinned copy of a curated book, as link params. */
export function pinnedCopy(b: Pick<CollectionBook, "src">): { source: CatalogSource; id: string } {
  const i = b.src.indexOf(":");
  return { source: b.src.slice(0, i) as CatalogSource, id: b.src.slice(i + 1) };
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** A curated book by title (and author, when given). */
export function curatedBook(title: string, author?: string): CollectionBook | undefined {
  const t = norm(title);
  const a = author ? norm(author) : "";
  for (const c of COLLECTIONS)
    for (const b of c.books) if (norm(b.title) === t && (!a || norm(b.author) === a)) return b;
  return undefined;
}
