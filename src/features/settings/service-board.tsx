import { ChartNoAxesColumn, Check, Mail, Sparkles, Store, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { firstMissing, HOSTED_DIALOG, isServerService, type Service, type ServiceId } from "@/features/settings/services";
import { OpenDialog } from "@/features/settings/settings-dialog";

const ICON: Record<ServiceId, LucideIcon> = { google: Store, data: ChartNoAxesColumn, ai: Sparkles, email: Mail };

export const serviceDialog = (id: ServiceId) => `set-service-${id}`;

async function ServiceCard({ service }: { service: Service }) {
  const t = await getTranslations("app.telas.settings");
  const Icon = ICON[service.id];
  const name = t(`service.${service.id}.name`);
  const action = service.on ? t("change") : isServerService(service.id) ? t("howTo") : t("connect");
  const locked = service.on && !service.hosted && isServerService(service.id);
  return (
    <li className="set-service" data-on={service.on || undefined}>
      <div className="set-service-top">
        <span className="set-service-icon">
          <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        </span>
        <span className="set-service-state">
          {service.on ? <Check size={14} strokeWidth={2.4} aria-hidden="true" /> : null}
          {service.on ? t("on") : t("off")}
        </span>
      </div>
      <div className="set-service-text">
        <h3 className="set-service-name">{name}</h3>
        <p>{t(`service.${service.id}.powers`)}</p>
      </div>
      <div className="set-service-foot">
        <span className="set-service-detail">{service.detail ?? (locked ? t("onServer") : null)}</span>
        {locked ? null : (
          <OpenDialog dialog={service.hosted && isServerService(service.id) ? HOSTED_DIALOG : serviceDialog(service.id)} className="oml-btn2 oml-sm" label={`${action}: ${name}`}>
            {action}
          </OpenDialog>
        )}
      </div>
    </li>
  );
}

export async function ServiceBoard({ services }: { services: Service[] }) {
  const t = await getTranslations("app.telas.settings");
  const on = services.filter((service) => service.on).length;
  const missing = firstMissing(services);
  return (
    <section className="oml-hero oml-hero-wide" aria-labelledby="set-hero-title">
      <div className="oml-hero-panel set-hero-text">
        <p className="set-hero-label">{t("servicesOn")}</p>
        <p className="set-hero-count">
          <strong>{on}</strong> {t("ofTotal", { total: services.length })}
        </p>
        <span className="set-hero-bar" aria-hidden="true">
          {services.map((service) => (
            <i key={service.id} data-on={service.on || undefined} />
          ))}
        </span>
        <div className="set-hero-next">
          <h2 id="set-hero-title">{missing ? t(`service.${missing.id}.offTitle`) : t("allOnTitle")}</h2>
          <p>{missing ? t(`service.${missing.id}.offBody`) : t("allOnBody")}</p>
        </div>
        {missing ? (
          <OpenDialog dialog={serviceDialog(missing.id)} className="oml-btn set-hero-button">
            {t(`service.${missing.id}.turnOn`)}
          </OpenDialog>
        ) : null}
      </div>
      <ul className="set-services">
        {services.map((service) => (
          <ServiceCard key={service.id} service={service} />
        ))}
      </ul>
    </section>
  );
}
