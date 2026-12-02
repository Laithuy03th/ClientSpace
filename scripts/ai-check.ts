/**
 * `npm run ai:check`: one tiny request with the AI settings in .env, to confirm the key, the model and the cap before turning the feature on.
 * Costs a fraction of a US cent. Never prints the key. Exits 1 with the reason when something is missing or refused.
 */
import Anthropic from '@anthropic-ai/sdk';
import { capabilities, env } from '../src/lib/env';
import { PRICE } from '../src/modules/ai/service';

const e = env(), miss = [
  e.AI_PROVIDER !== 'anthropic' && 'AI_PROVIDER=anthropic',
  !e.ANTHROPIC_API_KEY && 'ANTHROPIC_API_KEY',
  !e.AI_MODEL && 'AI_MODEL (vd. claude-opus-5-5)',
  !(e.AI_MONTHLY_CAP_CENTS > 0) && 'AI_MONTHLY_CAP_CENTS > 0',
].filter(Boolean);
if (miss.length) { console.log('Chưa đủ cấu hình AI. Cần điền trong .env: ' + miss.join(', ')); process.exit(1); }
if (!PRICE[e.AI_MODEL!]) console.log(`Lưu ý: chưa có đơn giá cho ${e.AI_MODEL}; trần chi phí sẽ tính theo mức cao nhất (10/50 USD mỗi triệu token).`);
try {
  const res = await new Anthropic({ apiKey: e.ANTHROPIC_API_KEY!, maxRetries: 0, timeout: 60_000 }).beta.messages.create({
    model: e.AI_MODEL!, max_tokens: 400, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', output_config: { effort: 'low' },
    messages: [{ role: 'user', content: 'Trả lời đúng một từ: OK' }],
  });
  const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
  console.log(`Kết nối được. Model trả lời: ${res.model}. Token vào/ra: ${res.usage.input_tokens}/${res.usage.output_tokens}. stop_reason: ${res.stop_reason}. Nội dung: ${text.slice(0, 40)}`);
  console.log(capabilities().ai ? 'Tính năng AI sẽ bật sau khi khởi động lại app (gói của studio cũng phải có quyền AI).' : 'Cấu hình chưa bật được tính năng AI.');
} catch (err) {
  if (err instanceof Anthropic.AuthenticationError) console.log('Khoá API không hợp lệ hoặc đã bị thu hồi.');
  else if (err instanceof Anthropic.PermissionDeniedError) console.log('Khoá không có quyền dùng model này, hoặc tài khoản chưa nạp credit.');
  else if (err instanceof Anthropic.NotFoundError) console.log(`Không tìm thấy model "${e.AI_MODEL}". Kiểm tra lại AI_MODEL.`);
  else if (err instanceof Anthropic.RateLimitError) console.log('Bị giới hạn tốc độ hoặc hết credit. Thử lại sau.');
  else if (err instanceof Anthropic.BadRequestError) console.log('Yêu cầu bị từ chối: ' + err.message.slice(0, 200));
  else if (err instanceof Anthropic.APIError) console.log(`Lỗi từ Anthropic (${err.status ?? 'mạng'}).`);
  else console.log('Không kết nối được tới Anthropic.');
  process.exit(1);
}
