import React from 'react';

export const BibliotecaTab: React.FC = () => {
  const articles = [
    {
      title: 'Doença do Disco Intervertebral (DDIV)',
      summary:
        'Controle rigoroso de peso — a obesidade é o principal fator de risco modificável. Evite saltos de sofás/camas e utilize rampas e escadas adaptadas em raças predispostas (Dachshund, Bulldog Francês, Shih Tzu, Corgi).',
      ref: 'ACVIM Consensus Statement on canine intervertebral disc disease. J Vet Intern Med. 2020.',
    },
    {
      title: 'Pancreatite Aguda em Cães',
      summary:
        'Dieta equilibrada com baixo teor de gordura especialmente em Schnauzers Miniatura e cães com hiperlipidemia. Nunca ofereça restos de mesa, frituras, embutidos ou pele de aves.',
      ref: 'ACVIM Consensus Statement on pancreatitis in dogs and cats. J Vet Intern Med. 2022.',
    },
    {
      title: 'Doença Renal Crônica (DRC)',
      summary:
        'Hidratação generosa com múltiplos bebedouros frescos. Evite exposição a nefrotóxicos (uvas, passas, anti-inflamatórios humanos). Check-up anual com creatinina, ureia, urinálise e SDMA a partir dos 7 anos.',
      ref: 'IRIS (International Renal Interest Society). IRIS Staging of CKD Guidelines. 2023.',
    },
    {
      title: 'Leishmaniose Visceral Canina & Vetores no Brasil',
      summary:
        'Em regiões brasileiras endêmicas, a prevenção multimodal combina coleiras repelentes de ação prolongada (deltametrina/flumetrina), telas protetoras e manejo ambiental contra o mosquito-palha (Lutzomyia longipalpis) ao entardecer.',
      ref: 'BRASIL / Brasileish & WSAVA Guidelines for Vector-Borne Diseases.',
    },
    {
      title: 'Saúde Periodontal & Longevidade',
      summary:
        'Mais de 80% dos cães acima de 3 anos apresentam doença periodontal. A escovação diária com pasta enzimática veterinária previne dor, perda dentária e bacteremia que afeta válvulas cardíacas e rins.',
      ref: 'WSAVA Global Dental Guidelines for Dogs and Cats.',
    },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#D4AF37]/35 bg-gradient-to-br from-[#122845] to-[#1D3B63] p-6 text-white shadow-sm">
        <h2 className="font-display text-2xl font-bold">Biblioteca Científica Veterinária</h2>
        <p className="mt-1 text-sm text-slate-200">
          Consensos clínicos internacionais e diretrizes preventivas aplicadas à realidade do Brasil.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {articles.map((art) => (
          <article
            key={art.title}
            className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm"
          >
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {art.title}
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {art.summary}
            </p>
            <p className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1F3A5F] text-xs text-slate-500 dark:text-slate-400">
              <strong>Referência:</strong> {art.ref}
            </p>
          </article>
        ))}
      </div>

      {/* Primeira imagem: logotipo circular no fim da última aba */}
      <div className="pt-8 pb-4 flex flex-col items-center justify-center text-center">
        <div className="rounded-full p-1.5 bg-[#08152A] border-2 border-[#D4AF37] shadow-xl">
          <img
            src="/assets/aistudio/file_000000000164820e88902dccd7d95062_e1128ee3.png"
            alt="Amor de Quatro Patas — Emblema Oficial"
            referrerPolicy="no-referrer"
            className="w-36 h-36 rounded-full object-cover"
          />
        </div>
        <p className="mt-3 font-display text-sm font-semibold tracking-wider uppercase text-[#9A7409] dark:text-[#FFD966]">
          Amor de Quatro Patas
        </p>
      </div>
    </div>
  );
};
