export function parseUserAgent(ua: string): { device: string; os: string; browser: string } {
  const device = /mobile|android|iphone|ipad/i.test(ua) ? 'Mobile' : 'Desktop';

  let os = 'Desconhecido';
  if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad/i.test(ua)) os = 'iOS';

  let browser = 'Desconhecido';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\//i.test(ua)) browser = 'Opera';
  else if (/chrome\/(\d+)/i.test(ua)) browser = `Chrome ${ua.match(/chrome\/(\d+)/i)?.[1]}`;
  else if (/firefox\/(\d+)/i.test(ua)) browser = `Firefox ${ua.match(/firefox\/(\d+)/i)?.[1]}`;
  else if (/safari\/(\d+)/i.test(ua) && !/chrome/i.test(ua)) browser = 'Safari';

  return { device, os, browser };
}
