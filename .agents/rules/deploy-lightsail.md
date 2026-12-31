---
trigger: always_on
---

# Despliegue en producción (AWS Lightsail)

- **Dominio:** `https://cursosceci.com` (y `www.cursosceci.com`)
- **Repositorio GitHub:** `https://github.com/gitady2024/cursosceci.git` (rama `master`)
- **Servidor:** AWS Lightsail (`Inverfondo-web`, Debian 12, Node v20, PM2 proceso `cursosceci` en puerto `3002`, Nginx en `/etc/nginx/conf.d/cursosceci.com.conf`).

## Regla después de cada `git push`
Siempre que se realice un `git push` en este proyecto, recuerda al usuario ejecutar en la terminal de Lightsail el comando de actualización:

```bash
cd /var/www/cursosceci && git pull && npm ci && NODE_OPTIONS="--max-old-space-size=1024" npm run build && pm2 restart cursosceci --update-env
```
