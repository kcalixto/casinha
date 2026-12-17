package push

import (
	"context"

	"github.com/SherClockHolmes/webpush-go"
)

// WebPushSender envia pelo protocolo Web Push com VAPID.
type WebPushSender struct {
	PrivateKey string
	PublicKey  string
	// Subject vai no JWT do VAPID. Use "https://<domínio do site>": a lib
	// prefixa "mailto:" em qualquer outra coisa, e a Apple exige um dos dois.
	Subject string
}

// pushTTL: quanto tempo o serviço de push guarda o aviso de um aparelho desligado.
const pushTTL = 24 * 60 * 60

func (w WebPushSender) Send(ctx context.Context, s Subscription, payload []byte) (int, error) {
	res, err := webpush.SendNotificationWithContext(ctx, payload, &webpush.Subscription{
		Endpoint: s.Endpoint,
		Keys:     webpush.Keys{P256dh: s.P256dh, Auth: s.Auth},
	}, &webpush.Options{
		Subscriber:      w.Subject,
		VAPIDPublicKey:  w.PublicKey,
		VAPIDPrivateKey: w.PrivateKey,
		TTL:             pushTTL,
		Urgency:         webpush.UrgencyNormal,
	})
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	return res.StatusCode, nil
}
