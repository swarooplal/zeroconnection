import type { Config } from '../config.js';

export interface SmsProvider {
  sendOtp(mobile: string, code: string): Promise<void>;
}

/** Dev only: prints the OTP to the server log. Refused in production by loadConfig. */
export class ConsoleSms implements SmsProvider {
  async sendOtp(mobile: string, code: string) {
    console.log(`[sms:dev] OTP for ${mobile}: ${code}`);
  }
}

/** MSG91 OTP flow API. Needs an approved DLT template. */
export class Msg91Sms implements SmsProvider {
  constructor(private authKey: string, private templateId: string) {}
  async sendOtp(mobile: string, code: string) {
    const res = await fetch('https://control.msg91.com/api/v5/otp?' + new URLSearchParams({ template_id: this.templateId, mobile: mobile.replace('+', ''), otp: code }), {
      method: 'POST',
      headers: { authkey: this.authKey, 'content-type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) throw new Error(`MSG91 failed with ${res.status}`);
  }
}

export function createSms(cfg: Config): SmsProvider {
  if (cfg.SMS_PROVIDER === 'msg91') {
    if (!cfg.MSG91_AUTH_KEY || !cfg.MSG91_TEMPLATE_ID) throw new Error('MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required');
    return new Msg91Sms(cfg.MSG91_AUTH_KEY, cfg.MSG91_TEMPLATE_ID);
  }
  return new ConsoleSms();
}
