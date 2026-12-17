export type EmailChannelTexts = { channel: string; emailTo: string; emailToHint: string; emailOff: string };

export function EmailChannel({
  ready,
  enabled,
  to,
  placeholder,
  texts,
}: {
  ready: boolean;
  enabled: boolean;
  to: string;
  placeholder: string;
  texts: EmailChannelTexts;
}) {
  if (!ready) {
    return (
      <>
        <input type="hidden" name="emailEnabled" value={enabled ? "on" : ""} />
        <input type="hidden" name="emailTo" value={to} />
        <label className="al-check" data-channel="email" data-ready="false">
          <input type="checkbox" checked={false} disabled readOnly aria-describedby="al-email-off" />
          <span className="oml-col al-type">
            <span>{texts.channel}</span>
            <span id="al-email-off" className="oml-hint" role="note">
              {texts.emailOff}
            </span>
          </span>
        </label>
      </>
    );
  }
  return (
    <>
      <label className="al-check" data-channel="email" data-ready="true">
        <input type="checkbox" name="emailEnabled" defaultChecked={enabled} />
        <span>{texts.channel}</span>
      </label>
      <label className="oml-lb al-target">
        {texts.emailTo}
        <input className="oml-in" name="emailTo" type="text" defaultValue={to} placeholder={placeholder} autoComplete="off" />
        <span className="oml-hint">{texts.emailToHint}</span>
      </label>
    </>
  );
}
