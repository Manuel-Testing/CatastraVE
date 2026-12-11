import { expect, test } from '@playwright/test';

const broker = {
  name: 'Broker E2E',
  email: 'broker.e2e@example.com',
  password: 'E2EPassword123!',
};

test.describe.configure({ mode: 'serial' });

test('renders the public catalog deterministically', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/CatastraVE/);
  await expect(
    page.getByRole('heading', {
      name: /Propiedades organizadas en Venezuela/i,
    })
  ).toBeVisible();
  await expect(
    page.getByText(/Tu vitrina de CatastraVE está limpia/i)
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Acceso Asesor \/ Broker/i })).toBeVisible();
});

test('claims the broker and can log in again', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: /Panel Broker y Asesores/i }).click();
  await expect(
    page.getByRole('heading', { name: /Configuración inicial del Broker/i })
  ).toBeVisible();

  await page.getByLabel(/Nombre completo del Broker/i).fill(broker.name);
  await page.getByLabel(/Correo electrónico corporativo/i).fill(broker.email);
  await page.getByLabel(/Contraseña maestra del Broker/i).fill(broker.password);
  await page.getByRole('button', { name: /Activar cuenta Broker y entrar/i }).click();

  await expect(
    page.getByRole('heading', { name: /Panel Administrativo · Broker E2E/i })
  ).toBeVisible();

  await page.getByRole('button', { name: /^Salir$/i }).click();
  await page.getByRole('button', { name: /Acceso Asesor \/ Broker/i }).click();
  await expect(
    page.getByRole('heading', { name: /Iniciar sesión \(Broker o Asesor\)/i })
  ).toBeVisible();

  await page.getByLabel(/Correo electrónico/i).fill(broker.email);
  await page.getByLabel(/Contraseña/i).fill(broker.password);
  await page.getByRole('button', { name: /Ingresar al Panel/i }).click();

  await expect(
    page.getByRole('heading', { name: /Panel Administrativo · Broker E2E/i })
  ).toBeVisible();
});
