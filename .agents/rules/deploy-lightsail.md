---
trigger: always_on
---

# Despliegue en producción (AWS Lightsail)

- **Dominio:** `https://cursosceci.com` (y `www.cursosceci.com`)
- **Repositorio GitHub:** `https://github.com/gitady2024/cursosceci.git` (rama `master`)
- **Servidor:** AWS Lightsail (`Inverfondo-web`, Debian 12, Node v20, PM2 proceso `cursosceci` en puerto `3002`, Nginx en `/etc/nginx/conf.d/cursosceci.com.conf`).

## Regla después de cada cambio en la app
Siempre que se realice un cambio en la app:
1. Hacer `git add`, `git commit` y `git push` a la rama `master` (sin esperar a que el usuario lo pida).
2. Mostrar al usuario el comando para ejecutar en la terminal de Lightsail de AWS:

```bash
cd /var/www/cursosceci && git pull && npm ci && NODE_OPTIONS="--max-old-space-size=1024" npm run build && pm2 restart cursosceci --update-env
```
