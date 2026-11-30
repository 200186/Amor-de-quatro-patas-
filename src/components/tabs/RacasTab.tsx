import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import {
  BRAZIL_DOG_BREEDS,
  FCI_GROUP_FILTERS,
  matchesGroupFilter,
} from '../../data/brazilBreeds';
import type { DogBreed, DogSize, PetProfile } from '../../types';

interface RacasTabProps {
  activePet: PetProfile;
  onSelectBreedForPet: (breed: DogBreed) => void;
}

const SIZE_LABEL: Record<DogSize, string> = {
  mini: 'Mini',
  pequeno: 'Pequeno',
  medio: 'Médio',
  grande: 'Grande',
  gigante: 'Gigante',
};

export const RacasTab: React.FC<RacasTabProps> = ({ activePet, onSelectBreedForPet }) => {
  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('Todos');
  const [sizeFilter, setSizeFilter] = useState<DogSize | 'all'>('all');
  const [aptOnly, setAptOnly] = useState(false);

  const filteredBreeds = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BRAZIL_DOG_BREEDS.filter((breed) => {
      if (!matchesGroupFilter(breed, groupFilter)) return false;
      if (sizeFilter !== 'all' && breed.size !== sizeFilter) return false;
      if (aptOnly && !breed.apartmentFriendly) return false;
      if (!q) return true;
      return (
        breed.name.toLowerCase().includes(q) ||
        breed.origin.toLowerCase().includes(q) ||
        breed.fciGroup.toLowerCase().includes(q) ||
        breed.temperament.some((t) => t.toLowerCase().includes(q)) ||
        breed.healthPredispositions.some((h) => h.toLowerCase().includes(q)) ||
        breed.behavioralTraits.toLowerCase().includes(q) ||
        breed.exerciseNeeds.toLowerCase().includes(q) ||
        breed.geneticPredispositions.toLowerCase().includes(q)
      );
    });
  }, [query, groupFilter, sizeFilter, aptOnly]);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Enciclopédia Completa de Raças no Brasil &amp; SRD
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Catálogo CBKC/FCI completo (Grupos 1 a 11), raças nacionais brasileiras e variações SRD (Sem Raça Definida) com predisposições clínicas e manejo no clima brasileiro.
            </p>
          </div>
          <div className="text-sm font-medium text-[#9A7409] dark:text-[#FFD966] tabular-nums whitespace-nowrap">
            {filteredBreeds.length} de {BRAZIL_DOG_BREEDS.length} perfis exibidos
          </div>
        </div>

        {/* Search & Filters */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar raça, SRD, país, sintoma..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] pl-10 pr-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              aria-label="Filtrar por grupo CBKC/FCI"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            >
              {FCI_GROUP_FILTERS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={sizeFilter}
              onChange={(e) => setSizeFilter(e.target.value as DogSize | 'all')}
              aria-label="Filtrar por porte"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            >
              <option value="all">Todos os portes</option>
              {(Object.keys(SIZE_LABEL) as DogSize[]).map((sz) => (
                <option key={sz} value={sz}>
                  Porte {SIZE_LABEL[sz]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setAptOnly(!aptOnly)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              aptOnly
                ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#9A7409] dark:text-[#FFD966]'
                : 'border-slate-300 dark:border-[#2A4A75] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A3354]'
            }`}
          >
            {aptOnly ? '✓ Adaptável a apartamento' : 'Filtrar: Adaptável a apartamento'}
          </button>
          {(query || groupFilter !== 'Todos' || sizeFilter !== 'all' || aptOnly) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGroupFilter('Todos');
                setSizeFilter('all');
                setAptOnly(false);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white underline"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </section>

      {filteredBreeds.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Nenhuma raça encontrada para os filtros selecionados.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBreeds.map((breed) => {
            const isSelected = activePet.breedId === breed.id;
            return (
              <article
                key={breed.id}
                className={`rounded-2xl border p-5 transition flex flex-col justify-between ${
                  isSelected
                    ? 'border-[#D4AF37] bg-[#D4AF37]/5 dark:bg-[#1A3354]'
                    : 'border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845]'
                }`}
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {breed.fciGroup} · {breed.origin} · Porte {SIZE_LABEL[breed.size]}
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {breed.name}
                  </h3>

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-[#0A1830] p-2.5 text-center border border-slate-200/70 dark:border-[#1F3A5F]">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-[#FFD966] tabular-nums">
                        {breed.weightRange.min}–{breed.weightRange.max} kg
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Peso</div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-[#FFD966] tabular-nums">
                        {breed.lifeExpectancy}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Vida</div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-[#FFD966] tabular-nums">
                        {breed.exerciseMinDay} min/d
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Exercício</div>
                    </div>
                  </div>

                  <div className="mt-3.5 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <p>
                      <strong className="text-slate-800 dark:text-slate-100">Temperamento:</strong>{' '}
                      {breed.temperament.join(', ')} · Altura: {breed.heightCm} · Apartamento:{' '}
                      {breed.apartmentFriendly ? 'Sim' : 'Prefere casa/quintal'}
                    </p>
                    <p>
                      <strong className="text-slate-800 dark:text-slate-100">Comportamento:</strong>{' '}
                      {breed.behavioralTraits}
                    </p>
                    <p>
                      <strong className="text-slate-800 dark:text-slate-100">Necessidades de exercício:</strong>{' '}
                      {breed.exerciseNeeds}
                    </p>
                    <p>
                      <strong className="text-slate-800 dark:text-slate-100">Pelagem e higiene:</strong>{' '}
                      {breed.coatCare}
                    </p>
                    <p>
                      <strong className="text-slate-800 dark:text-slate-100">Predisposições genéticas:</strong>{' '}
                      {breed.geneticPredispositions}
                    </p>
                    <p>
                      <strong className="text-[#9A7409] dark:text-[#FFD966]">Clima Brasil:</strong>{' '}
                      {breed.brazilClimateTip}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => onSelectBreedForPet(breed)}
                  className={`mt-4 w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    isSelected
                      ? 'bg-emerald-600 text-white'
                      : 'border border-[#D4AF37]/60 bg-[#D4AF37]/10 text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/20'
                  }`}
                >
                  {isSelected && <Check className="w-4 h-4" />}
                  <span>
                    {isSelected
                      ? `Raça ativa de ${activePet.name}`
                      : `Aplicar ao perfil de ${activePet.name}`}
                  </span>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
