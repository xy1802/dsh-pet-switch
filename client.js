/**
 * Client half of dsh-pet-switch: one always-visible sidebar button that shows
 * or hides the dsh-pet whale-girl pet.
 *
 * It talks to dsh-pet's own host routes (`/dsh-pet-7340`): GET `/config` reads
 * the merged pet config and POST `/pet-display` moves one pet between
 * web / desktop / both / none. dsh-pet itself notices the config change through
 * its `/state` poll, so the pet appears or disappears without a page reload.
 */
window.__ModuleLoader__.load({
  id: 'dsh-pet-switch',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'pet.switch';
    const DICTS = {
      zh: { show: '显示鲸鱼娘', hide: '隐藏鲸鱼娘', busy: '正在切换…', failed: '切换失败' },
      en: { show: 'Show the pet', hide: 'Hide the pet', busy: 'Switching…', failed: 'Switch failed' },
    };

    /** dsh-pet 的宿主路由段；与文档挂载前缀拼成同源地址。 */
    function routeBase() {
      try {
        return new URL(document.baseURI).pathname.replace(/\/+$/, '') + '/dsh-pet-7340';
      } catch {
        return '/dsh-pet-7340';
      }
    }

    /** 只拍平出「id + display」，不解析 dsh-pet 的完整配置结构。 */
    function flatten(cfg) {
      const pets = [];
      for (const conf of Object.values(cfg || {})) {
        if (!conf || !Array.isArray(conf.pets)) continue;
        for (const pet of conf.pets) {
          if (!pet || typeof pet !== 'object') continue;
          pets.push({ id: String(pet.id ?? ''), display: String(pet.display ?? '') });
        }
      }
      return pets;
    }

    const isShown = (pet) => pet.display === 'web' || pet.display === 'both';

    const CSS = [
      '.dsh-pet-switch{display:inline-flex;align-items:center;justify-content:center;',
      'width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;',
      'color:var(--dsw-alias-label-secondary);cursor:pointer;flex:none}',
      '.dsh-pet-switch:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.dsh-pet-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dsh-pet-switch[aria-pressed="false"]{opacity:.55}',
      '.dsh-pet-switch[aria-pressed="false"]:hover{opacity:1}',
      '.dsh-pet-switch:disabled{cursor:default;opacity:.4}',
    ].join('');

    /** 鲸鱼轮廓（原创简笔），眼睛用侧栏底色挖空。 */
    function WhaleIcon() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' },
        h('path', {
          fill: 'currentColor',
          d:
            'M3.1 13.2C3.1 10.2 6.1 7.8 10 7.8c3.4 0 6.2 1.5 7.5 3.9l3.1-2.2c.5-.4 1.2 0 1.1.6l-.7 4.1c-.1.5-.6.8-1.1.6l-2.7-1.4c-1.3 2.1-4 3.4-7.2 3.4-3.9 0-6.9-1.5-6.9-3.6z',
        }),
        h('circle', { cx: 7.4, cy: 11.6, r: 0.85, fill: 'var(--dsw-specific-sidebar-fill)' })
      );
    }

    function PetSwitch(props) {
      const t = props.t;
      const [busy, setBusy] = React.useState(false);
      const [ready, setReady] = React.useState(false);
      const [shown, setShown] = React.useState(false);
      const [error, setError] = React.useState('');
      const hiddenIds = React.useRef([]);
      const alive = React.useRef(true);

      const load = React.useCallback(async () => {
        const res = await fetch(routeBase() + '/config', { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const body = await res.json();
        if (!body || body.ok === false) throw new Error('config failed');
        return body;
      }, []);

      const apply = React.useCallback((cfg) => {
        setShown(flatten(cfg).some(isShown));
        setReady(true);
      }, []);

      React.useEffect(() => {
        alive.current = true;
        let timer = null;
        const tick = async () => {
          if (document.hidden) return;
          try {
            const cfg = await load();
            if (alive.current) apply(cfg);
          } catch {
            /* 页面加载瞬间 dsh-pet 路由还没挂上时保持现状即可 */
          }
        };
        void tick();
        timer = setInterval(tick, 5000);
        return () => {
          alive.current = false;
          if (timer !== null) clearInterval(timer);
        };
      }, [load, apply]);

      const postDisplay = async (id, display) => {
        const res = await fetch(routeBase() + '/pet-display', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, display }),
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const body = await res.json();
        if (body && body.ok === false) throw new Error(String(body.message || body.reason || 'failed'));
        return body;
      };

      const toggle = async () => {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
          const cfg = await load();
          const pets = flatten(cfg);
          const visible = pets.filter(isShown);
          let last = cfg;
          if (visible.length > 0) {
            hiddenIds.current = visible.map((pet) => pet.id);
            for (const pet of visible) last = await postDisplay(pet.id, 'none');
          } else {
            let ids = hiddenIds.current.filter((id) => pets.some((pet) => pet.id === id));
            if (ids.length === 0 && pets.length > 0) ids = [pets[0].id];
            for (const id of ids) last = await postDisplay(id, 'web');
          }
          if (alive.current) apply(last);
        } catch (e) {
          if (alive.current) setError(String((e && e.message) || e));
        } finally {
          if (alive.current) setBusy(false);
        }
      };

      const label = shown ? t('hide') : t('show');
      const title = error ? t('failed') + '：' + error : busy ? t('busy') : label;

      return h(
        React.Fragment,
        null,
        h('style', null, CSS),
        h(
          'button',
          {
            type: 'button',
            className: 'dsh-pet-switch',
            title,
            'aria-label': label,
            'aria-pressed': shown ? 'true' : 'false',
            disabled: busy || !ready,
            onClick: toggle,
          },
          h(WhaleIcon, null)
        )
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', DICTS.zh), 'dsh-pet-switch: zh');
        ctx.effect(() => ctx.locale.register(NS, 'en', DICTS.en), 'dsh-pet-switch: en');
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('sidebar.footer.action', function* () {
          yield ctx.slots.register(
            { name: 'sidebar.footer.action', id: 'pet-switch', order: 5, label: () => t('show') },
            (owner) => h(PetSwitch, { wide: owner.wide, t })
          );
        });
      },
    };
  },
});
