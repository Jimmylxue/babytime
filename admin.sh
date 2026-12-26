#!/bin/bash
set -euo pipefail

# 在服务器仓库根目录执行 bash admin.sh，只更新管理后台静态文件。
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/apps/server"
ENV_FILE="$SCRIPT_DIR/.env"

log() { printf '[admin-deploy] %s\n' "$1"; }
error() { printf '[admin-deploy] 错误：%s\n' "$1" >&2; exit 1; }

for cmd in node npm pnpm git curl; do
    command -v "$cmd" >/dev/null 2>&1 || error "未找到 $cmd，请先安装"
done

if [ -f "$ENV_FILE" ]; then
    set -a
    set +u
    # 与 server.sh 保持一致，使用同一份部署配置。
    source "$ENV_FILE"
    set -u
    set +a
fi
PORT="${PORT:-3000}"
ADMIN_DIR="${ADMIN_DIST_PATH:-$SCRIPT_DIR/apps/admin/dist}"
case "$ADMIN_DIR" in
    /*) ;;
    *) ADMIN_DIR="$SERVER_DIR/$ADMIN_DIR" ;;
esac

# 服务启动时才挂载后台目录，首次部署必须先运行完整服务端部署。
[ -f "$ADMIN_DIR/index.html" ] || error "未找到现有后台 $ADMIN_DIR/index.html，请先运行 bash server.sh"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/babytime-admin-deploy.XXXXXX")"
PUBLISHED=0
WORKTREE_ADDED=0
cleanup() {
    local status=$?
    local keep_work_dir=0
    if [ "$status" -ne 0 ] && [ "$PUBLISHED" -eq 1 ]; then
        if cp "$WORK_DIR/previous-index.html" "$ADMIN_DIR/.admin-rollback-index.html" &&
            mv -f "$ADMIN_DIR/.admin-rollback-index.html" "$ADMIN_DIR/index.html"; then
            log "已恢复上一版后台入口，旧静态资源仍保留"
        else
            keep_work_dir=1
            printf '[admin-deploy] 回滚失败，旧入口保存在 %s/previous-index.html\n' "$WORK_DIR" >&2
        fi
    fi
    if [ "$WORKTREE_ADDED" -eq 1 ]; then
        git -C "$SCRIPT_DIR" worktree remove --force "$WORK_DIR/source" || \
            printf '[admin-deploy] 清理临时工作树失败：%s\n' "$WORK_DIR/source" >&2
    fi
    if [ "$keep_work_dir" -eq 0 ]; then rm -rf "$WORK_DIR"; fi
    exit "$status"
}
trap cleanup EXIT

BASE_URL="http://127.0.0.1:$PORT/admin/"
curl -fsS --max-time 10 "$BASE_URL" -o "$WORK_DIR/current.html" || error "无法访问 $BASE_URL，请检查服务状态"
cmp -s "$ADMIN_DIR/index.html" "$WORK_DIR/current.html" || error "运行中服务返回的后台与 $ADMIN_DIR 不一致，请检查 ADMIN_DIST_PATH"

cd "$SCRIPT_DIR"
[ -d .git ] || error "当前目录不是 Git 仓库"
BRANCH="$(git symbolic-ref --quiet --short HEAD)" || error "当前处于 detached HEAD，请先切回部署分支"
log "获取 origin/$BRANCH 最新代码..."
git fetch origin "$BRANCH" || error "获取代码失败，后台未更新"
git worktree add --detach "$WORK_DIR/source" FETCH_HEAD
WORKTREE_ADDED=1
log "后台版本：$(git -C "$WORK_DIR/source" rev-parse --short HEAD)"

log "安装管理后台依赖..."
cd "$WORK_DIR/source"
pnpm install --filter @baby-time/admin --frozen-lockfile --ignore-scripts --prod=false
log "在临时目录构建管理后台..."
npm --prefix apps/admin run build -- --outDir "$WORK_DIR/dist"
[ -s "$WORK_DIR/dist/index.html" ] || error "构建结果缺少 index.html"

# 先发布资源，再以同目录 rename 切换 HTML。旧的带哈希资源不删除，
# 避免已经打开页面的用户加载旧版本资源时遇到 404。
log "发布静态资源..."
for path in "$WORK_DIR/dist"/* "$WORK_DIR/dist"/.[!.]* "$WORK_DIR/dist"/..?*; do
    [ -e "$path" ] || continue
    [ "$(basename "$path")" = index.html ] && continue
    cp -R "$path" "$ADMIN_DIR/"
done
cp "$ADMIN_DIR/index.html" "$WORK_DIR/previous-index.html"
cp "$WORK_DIR/dist/index.html" "$ADMIN_DIR/.admin-next-index.html"
mv -f "$ADMIN_DIR/.admin-next-index.html" "$ADMIN_DIR/index.html"
PUBLISHED=1

log "验证后台入口..."
curl -fsS --max-time 10 "$BASE_URL" -o "$WORK_DIR/deployed.html" || error "后台入口不可访问"
cmp -s "$WORK_DIR/dist/index.html" "$WORK_DIR/deployed.html" || error "后台返回的入口不是新版本"
PUBLISHED=0
log "管理后台更新完成，服务端进程未重启。请在浏览器刷新并验证登录和常用页面。"
