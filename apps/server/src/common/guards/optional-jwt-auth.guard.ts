import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * 可选登录：带有效 token 时挂 req.user，无 token / 过期时放行为游客（req.user 为 null）。
 * 用于「登录态只影响已读标记、内容本身公开」的接口（公告列表/详情）。
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest(err, user) {
    return user || null;
  }
}
