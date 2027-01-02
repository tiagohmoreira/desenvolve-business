import {field,form} from './formularios.js?v=20270102-status';
import { db } from '../core/supabase.js?v=melhorias-20261206';
import { app, button, el, input, notify, run, section } from '../core/ui.js';

export function access(title, render, signup = false) {
  const show = async () => {
    if (db.session) {
      app.replaceChildren(el('div', { class: 'linha' },
        el('p', {}, db.session.user.email),
        button('Sair', async () => {
          await run(() => db.logout());
          show();
        }, 'secundario')));
      await run(render);
      if (db.session) return;
    }
    const email = input('email', { type: 'email', required: true, autocomplete: 'email' });
    const password = input('password', { type: 'password', minlength: 8, required: true, autocomplete: 'current-password' });
    const login = form('Entrar', [field('E-mail', email), field('Senha', password)], async data => {
      await db.login(data.email, data.password);
      await show();
    });
    const panel = section('Acesso com e-mail', login);
    if (signup) {
      const signupForm = form('Criar conta', [
        field('E-mail', input('email', { type: 'email', required: true, autocomplete: 'email' })),
        field('Senha', input('password', { type: 'password', minlength: 8, required: true, autocomplete: 'new-password' })),
      ], async data => {
        await db.signup(data.email, data.password);
        if (db.session) await show();
        else notify('Confira seu e-mail para confirmar o cadastro. Depois, volte a esta página para entrar.');
      });
      panel.append(el('details', {}, el('summary', {}, 'Criar minha conta'), signupForm));
    }
    app.replaceChildren(el('div', { class: 'hero acesso' }, el('h1', {}, title), panel));
  };
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  show();
}

