"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";

import { matchCountries, type CountryOption } from "./countries";

export function CountryField({ id, countries, value, onChange }: { id: string; countries: readonly CountryOption[]; value: string; onChange: (id: string) => void }) {
  const t = useTranslations("app.pre.search");
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = countries.find((country) => country.id === value);
  const shown = matchCountries(countries, text ?? "");
  const activeCountry = open ? shown[active] : undefined;
  const optionId = (country: CountryOption) => `${listId}-${country.id}`;

  useEffect(() => {
    if (open) listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active, text]);

  function show() {
    if (open) return;
    setText(null);
    setActive(Math.max(0, countries.findIndex((country) => country.id === value)));
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setText(null);
  }

  function choose(country: CountryOption) {
    onChange(country.id);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => Math.min(shown.length - 1, Math.max(0, current + step)));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeCountry) choose(activeCountry);
      return;
    }
    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="cx-pre-analysis-country">
      <input
        id={id}
        className="oml-in cx-pre-analysis-country-input"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={activeCountry ? optionId(activeCountry) : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={t("countryPlaceholder")}
        value={text ?? chosen?.name ?? ""}
        onFocus={(event) => {
          event.currentTarget.select();
          show();
        }}
        onClick={show}
        onBlur={close}
        onChange={(event) => {
          setText(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      <ChevronDown size={16} strokeWidth={1.8} className="cx-pre-analysis-country-icon" aria-hidden="true" />
      <ul id={listId} ref={listRef} className="cx-pre-analysis-country-list" role="listbox" aria-label={t("country")} hidden={!open || shown.length === 0}>
        {open
          ? shown.map((country, index) => (
              <li
                key={country.id}
                id={optionId(country)}
                role="option"
                aria-selected={country.id === value}
                data-active={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(country)}
              >
                {country.name}
              </li>
            ))
          : null}
      </ul>
      {open && shown.length === 0 ? (
        <p className="cx-pre-analysis-country-list cx-pre-analysis-country-none" role="status">
          {t("countryNone")}
        </p>
      ) : null}
    </div>
  );
}
